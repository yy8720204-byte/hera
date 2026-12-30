import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, logServerError, readJson, withUser } from '~/lib/.server/http.server';
import {
  deleteProvider,
  getProfile,
  getSystemSettings,
  getProviderSecret,
  listProviders,
  saveProvider,
  updateProfile,
  updateProviderModels,
  type ProviderKind,
} from '~/lib/.server/data.server';
import { ProviderError, validateProvider } from '~/lib/.server/llm/providers';
import { enforceRateLimit } from '~/lib/.server/rate-limit.server';

const providerSchema = z.enum(['openai', 'anthropic', 'google', 'groq', 'openrouter', 'ollama']);

const actionSchema = z.discriminatedUnion('intent', [
  z.object({
    intent: z.literal('save'),
    providerId: z.string().max(64).optional(),
    provider: providerSchema,
    label: z.string().max(60).optional(),
    apiKey: z.string().max(500).optional(),
    baseUrl: z.string().max(300).optional(),
  }),
  z.object({ intent: z.literal('fetchModels'), providerId: z.string().min(1).max(64) }),
  z.object({ intent: z.literal('delete'), providerId: z.string().min(1).max(64) }),
  z.object({
    intent: z.literal('setDefault'),
    providerId: z.string().min(1).max(64),
    model: z.string().min(1).max(160),
  }),
]);

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const [providers, profile] = await Promise.all([listProviders(user.uid), getProfile(user.uid)]);

    return jsonOk({
      providers,
      defaults: { providerId: profile.defaultProviderId, model: profile.defaultModel },
      encryptionConfigured: Boolean(process.env.HERA_ENCRYPTION_KEY),
    });
  });
}

export async function action({ request }: ActionFunctionArgs) {
  return withUser(request, async (user) => {
    enforceRateLimit(user.uid, 'providers', 30);

    const parsed = actionSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid provider request.');
    }

    const body = parsed.data;

    try {
      if (body.intent === 'save') {
        const system = await getSystemSettings();

        if (system.maintenanceMode) {
          throw new HttpError(503, 'Hera is in maintenance mode. Provider changes are temporarily disabled.');
        }

        if (!system.enabledProviders.includes(body.provider)) {
          throw new HttpError(403, `${body.provider} is disabled by the administrator.`);
        }

        if (!process.env.HERA_ENCRYPTION_KEY) {
          throw new HttpError(
            500,
            'Server encryption key (HERA_ENCRYPTION_KEY) is not configured. Provider keys cannot be stored safely.',
          );
        }

        let existingKey: string | null = null;
        let existingBaseUrl: string | null = null;

        if (body.providerId) {
          const existing = await getProviderSecret(user.uid, body.providerId);
          existingKey = existing.apiKey;
          existingBaseUrl = existing.baseUrl;
        }

        const apiKey = (body.apiKey || '').trim() || existingKey || null;
        const baseUrl = body.provider === 'ollama' ? (body.baseUrl || existingBaseUrl || '').trim() || null : null;

        if (body.provider !== 'ollama' && !apiKey) {
          throw new HttpError(400, 'An API key is required for this provider.');
        }

        if (body.provider === 'ollama' && !body.baseUrl && !existingBaseUrl) {
          // Default Ollama URL is allowed; validation below will confirm it is reachable.
        }

        const models = await validateProvider({
          provider: body.provider as ProviderKind,
          apiKey: existingKey && !body.apiKey ? existingKey : apiKey,
          baseUrl,
        });

        if (models.length === 0 && body.provider !== 'ollama') {
          throw new HttpError(400, 'The provider responded but returned no models. Check your account access.');
        }

        const saved = await saveProvider(
          user.uid,
          {
            provider: body.provider as ProviderKind,
            label: body.label,
            apiKey,
            baseUrl,
            models,
          },
          body.providerId,
        );

        return jsonOk({ provider: saved, models });
      }

      if (body.intent === 'fetchModels') {
        const creds = await getProviderSecret(user.uid, body.providerId);
        const models = await validateProvider(creds);
        await updateProviderModels(user.uid, body.providerId, models);

        return jsonOk({ models });
      }

      if (body.intent === 'delete') {
        await deleteProvider(user.uid, body.providerId);

        return jsonOk({ deleted: true });
      }

      // setDefault
      const creds = await getProviderSecret(user.uid, body.providerId);
      await updateProfile(user.uid, { defaultProviderId: creds.id, defaultModel: body.model });

      return jsonOk({ providerId: creds.id, model: body.model });
    } catch (error) {
      if (error instanceof ProviderError) {
        throw new HttpError(error.status, error.message);
      }

      logServerError('providers', error);
      throw error;
    }
  });
}
