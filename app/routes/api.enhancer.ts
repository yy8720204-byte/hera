import type { ActionFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, logServerError, readJson, withUser, jsonError } from '~/lib/.server/http.server';
import { addUsageLog, getProfile, getProject, getProviderSecret } from '~/lib/.server/data.server';
import { ProviderError } from '~/lib/.server/llm/providers';
import { streamChat } from '~/lib/.server/llm/stream-text';
import { enforceRateLimit } from '~/lib/.server/rate-limit.server';

const bodySchema = z.object({
  message: z.string().min(1).max(8000),
  projectId: z.string().max(64).nullish(),
  providerId: z.string().max(64).nullish(),
  model: z.string().max(160).nullish(),
});

const SYSTEM_PROMPT = `You improve prompts for an AI application builder.
Rewrite the user's prompt into a clear, specific, well-structured prompt describing the application to build: features, pages, data model, UI details and constraints.
Only respond with the improved prompt and nothing else. Do not use markdown fences.`;

const encoder = new TextEncoder();

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    enforceRateLimit(user.uid, 'enhancer', 20);

    const parsed = bodySchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid enhancement request.');
    }

    let project = null;

    if (parsed.data.projectId) {
      project = await getProject(user.uid, parsed.data.projectId);
    }

    const profile = await getProfile(user.uid);
    const providerId = parsed.data.providerId || project?.providerId || profile.defaultProviderId;
    const model = parsed.data.model || project?.model || profile.defaultModel;

    if (!providerId || !model) {
      throw new HttpError(400, 'Select a provider and model before enhancing a prompt.');
    }

    const creds = await getProviderSecret(user.uid, providerId);
    const stream = streamChat({
      creds,
      model,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `<original_prompt>\n${parsed.data.message}\n</original_prompt>`,
        },
      ],
      maxTokens: 2048,
      signal: request.signal,
    });

    let first;

    try {
      first = await stream.next();
    } catch (error) {
      if (error instanceof ProviderError) {
        throw new HttpError(error.status, error.message);
      }

      if ((error as any)?.name === 'AbortError') {
        return new Response(null, { status: 499 });
      }

      throw error;
    }

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          let pending = first;

          while (!pending.done) {
            if (pending.value.type === 'text') {
              controller.enqueue(encoder.encode(pending.value.text));
            }

            pending = await stream.next();
          }

          controller.close();

          await addUsageLog(user.uid, {
            projectId: project?.id || null,
            provider: creds.provider,
            model,
            kind: 'enhancer',
            promptTokens: null,
            completionTokens: null,
            totalTokens: null,
            status: 'ok',
          }).catch(() => undefined);
        } catch (error) {
          logServerError('enhancer-stream', error);
          controller.error(error);
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache, no-transform' },
    });
  });
}
