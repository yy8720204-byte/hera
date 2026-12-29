import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import { deleteProject, getProject, updateProject } from '~/lib/.server/data.server';

const updateSchema = z.object({
  name: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  providerId: z.string().max(64).nullable().optional(),
  model: z.string().max(160).nullable().optional(),
});

export async function loader({ request, params }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const project = await getProject(user.uid, params.id || '');

    return jsonOk({ project });
  });
}

export async function action({ request, params }: ActionFunctionArgs) {
  return withUser(request, async (user) => {
    const method = request.method.toUpperCase();

    if (method === 'PATCH' || method === 'PUT') {
      const parsed = updateSchema.safeParse(await readJson(request));

      if (!parsed.success) {
        throw new HttpError(400, 'Invalid project update.');
      }

      const project = await updateProject(user.uid, params.id || '', parsed.data);

      return jsonOk({ project });
    }

    if (method === 'DELETE') {
      await deleteProject(user.uid, params.id || '');

      return jsonOk({ deleted: true });
    }

    throw new HttpError(405, 'Method not allowed');
  });
}
