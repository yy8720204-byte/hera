import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser, jsonError } from '~/lib/.server/http.server';
import { createProject, listProjects } from '~/lib/.server/data.server';
import { enforceRateLimit } from '~/lib/.server/rate-limit.server';

const createSchema = z.object({
  name: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
});

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const projects = await listProjects(user.uid);

    return jsonOk({ projects });
  });
}

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    enforceRateLimit(user.uid, 'projects-create', 20);

    const parsed = createSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid project data.');
    }

    const project = await createProject(user.uid, parsed.data);

    return jsonOk({ project }, 201);
  });
}
