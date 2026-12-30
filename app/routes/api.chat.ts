import type { ActionFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, logServerError, readJson, withUser } from '~/lib/.server/http.server';
import { addUsageLog, getProfile, getProject, getProviderSecret, getSystemSettings } from '~/lib/.server/data.server';
import {
  buildSystemPrompt,
  resolveProjectManifest,
  sanitizeMessages,
  streamChat,
  type ProviderStreamEvent,
} from '~/lib/.server/llm/stream-text';
import { ProviderError } from '~/lib/.server/llm/providers';
import { redactSecrets } from '~/lib/.server/crypto.server';
import { enforceRateLimit } from '~/lib/.server/rate-limit.server';
import { MAX_RESPONSE_SEGMENTS, MAX_TOKENS } from '~/lib/.server/llm/constants';
import { CONTINUE_PROMPT } from '~/lib/.server/llm/prompts';

const chatRequestSchema = z.object({
  projectId: z.string().min(1).max(64),
  providerId: z.string().max(64).nullish(),
  model: z.string().max(160).nullish(),
  manifest: z.array(z.string().max(300)).max(600).optional(),
  messages: z.array(z.unknown()).max(300),
});

const encoder = new TextEncoder();

/** Encodes a text delta using the AI SDK data stream protocol consumed by useChat. */
function textPart(value: string): string {
  return `0:${JSON.stringify(value)}\n`;
}

function errorPart(value: string): string {
  return `3:${JSON.stringify(value)}\n`;
}

function finishPart(finishReason: string, usage: { promptTokens: number; completionTokens: number }): string {
  return `d:${JSON.stringify({ finishReason, usage })}\n`;
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
      status: 405,
      headers: { 'content-type': 'application/json' },
    });
  }

  return withUser(request, async (user) => {
    enforceRateLimit(user.uid, 'chat', 20);

    const systemSettings = await getSystemSettings();

    if (systemSettings.maintenanceMode) {
      throw new HttpError(503, 'Hera is in maintenance mode. AI generation is temporarily disabled.');
    }

    const parsedBody = chatRequestSchema.safeParse(await readJson(request));

    if (!parsedBody.success) {
      throw new HttpError(400, 'Invalid chat request.');
    }

    const body = parsedBody.data;
    const messages = sanitizeMessages(body.messages);

    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      throw new HttpError(400, 'A user message is required.');
    }

    const project = await getProject(user.uid, body.projectId);
    const profile = await getProfile(user.uid);
    const providerId = body.providerId || project.providerId || profile.defaultProviderId;
    const model = body.model || project.model || profile.defaultModel;

    if (!providerId || !model) {
      throw new HttpError(400, 'Select a provider and model for this project before sending a prompt.');
    }

    const creds = await getProviderSecret(user.uid, providerId);

    if (!systemSettings.enabledProviders.includes(creds.provider)) {
      throw new HttpError(403, 'This AI provider is disabled by the administrator.');
    }

    const manifestContext = await resolveProjectManifest(user.uid, body.projectId, project.name, body.manifest);
    const system = buildSystemPrompt(manifestContext);

    // Resolve credentials/connection errors before starting the stream so the client gets a clean HTTP error.
    const preflight = streamChat({
      creds,
      model,
      system,
      messages,
      maxTokens: MAX_TOKENS,
      signal: request.signal,
    });

    let firstEvent: IteratorResult<ProviderStreamEvent>;

    try {
      firstEvent = await preflight.next();
    } catch (error) {
      if (error instanceof ProviderError) {
        return new Response(JSON.stringify({ ok: false, error: error.message }), {
          status: error.status,
          headers: { 'content-type': 'application/json' },
        });
      }

      if ((error as any)?.name === 'AbortError') {
        return new Response(null, { status: 499 });
      }

      throw error;
    }

    const conversation = messages.map((message) => ({ role: message.role, content: message.content }));
    const startedAt = Date.now();

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let totalPrompt = 0;
        let totalCompletion = 0;
        let accumulated = '';
        let finalReason: 'stop' | 'length' = 'stop';
        let current = preflight;
        let pending = firstEvent;
        let switches = 0;

        const send = (chunk: string) => {
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            // Client disconnected.
          }
        };

        try {
          while (true) {
            while (!pending.done) {
              const event = pending.value;

              if (event.type === 'text') {
                accumulated += event.text;
                send(textPart(event.text));
              } else if (event.type === 'done') {
                totalPrompt += event.usage?.promptTokens || 0;
                totalCompletion += event.usage?.completionTokens || 0;
                finalReason = event.finishReason;
              }

              pending = await current.next();
            }

            if (finalReason === 'length' && switches < MAX_RESPONSE_SEGMENTS && !request.signal.aborted) {
              switches++;
              conversation.push({ role: 'assistant', content: accumulated });
              conversation.push({ role: 'user', content: CONTINUE_PROMPT });
              accumulated = '';
              finalReason = 'stop';
              current = streamChat({
                creds,
                model,
                system,
                messages: conversation,
                maxTokens: MAX_TOKENS,
                signal: request.signal,
              });
              pending = await current.next();

              continue;
            }

            break;
          }

          send(
            finishPart(finalReason === 'length' ? 'length' : 'stop', {
              promptTokens: totalPrompt || 0,
              completionTokens: totalCompletion || 0,
            }),
          );
          controller.close();

          await addUsageLog(user.uid, {
            projectId: project.id,
            provider: creds.provider,
            model,
            kind: 'chat',
            promptTokens: totalPrompt || null,
            completionTokens: totalCompletion || null,
            totalTokens: totalPrompt + totalCompletion || null,
            status: 'ok',
          }).catch((error) => logServerError('usage-log', error));
        } catch (error) {
          if ((error as any)?.name === 'AbortError' || request.signal.aborted) {
            try {
              controller.close();
            } catch {
              // ignore
            }

            await addUsageLog(user.uid, {
              projectId: project.id,
              provider: creds.provider,
              model,
              kind: 'chat',
              promptTokens: totalPrompt || null,
              completionTokens: totalCompletion || null,
              totalTokens: totalPrompt + totalCompletion || null,
              status: 'aborted',
            }).catch(() => undefined);

            return;
          }

          const message =
            error instanceof ProviderError
              ? error.message
              : 'The AI provider stream was interrupted. Please try again.';

          if (!(error instanceof ProviderError)) {
            logServerError('chat-stream', error);
          }

          send(errorPart(message));
          send(finishPart('error', { promptTokens: 0, completionTokens: 0 }));

          try {
            controller.close();
          } catch {
            // ignore
          }

          await addUsageLog(user.uid, {
            projectId: project.id,
            provider: creds.provider,
            model,
            kind: 'chat',
            promptTokens: totalPrompt || null,
            completionTokens: totalCompletion || null,
            totalTokens: totalPrompt + totalCompletion || null,
            status: 'error',
            error: redactSecrets(message).slice(0, 200),
          }).catch(() => undefined);
        } finally {
          void startedAt;
        }
      },
      cancel() {
        // The request signal is aborted by the runtime when the client disconnects.
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  });
}
