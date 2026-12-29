import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import { listMessages, saveMessages } from '~/lib/.server/data.server';

const messagesSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(400_000),
        createdAt: z.string().max(40).optional(),
      }),
    )
    .max(400),
});

export async function loader({ request, params }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const messages = await listMessages(user.uid, params.id || '');

    return jsonOk({ messages });
  });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const method = request.method.toUpperCase();

  if (method !== 'PUT' && method !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    const parsed = messagesSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid messages payload.');
    }

    const result = await saveMessages(user.uid, params.id || '', parsed.data.messages);

    return jsonOk(result);
  });
}
