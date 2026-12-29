import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser, jsonError } from '~/lib/.server/http.server';
import { getProfile, updateProfile } from '~/lib/.server/data.server';

const patchSchema = z.object({
  displayName: z.string().max(80).nullable().optional(),
  defaultProviderId: z.string().max(64).nullable().optional(),
  defaultModel: z.string().max(160).nullable().optional(),
  preferences: z.record(z.unknown()).optional(),
});

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const profile = await getProfile(user.uid);

    return jsonOk({ profile: { ...profile, isAdmin: user.isAdmin } });
  });
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'PATCH' && request.method.toUpperCase() !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    const parsed = patchSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid profile update.');
    }

    const profile = await updateProfile(user.uid, {
      displayName: parsed.data.displayName,
      defaultProviderId: parsed.data.defaultProviderId,
      defaultModel: parsed.data.defaultModel,
      preferences: parsed.data.preferences,
    });

    return jsonOk({ profile: { ...profile, isAdmin: user.isAdmin } });
  });
}
