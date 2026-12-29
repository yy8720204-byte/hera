import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import { listProjectFiles, syncProjectFiles } from '~/lib/.server/data.server';

const filesSchema = z.object({
  files: z
    .array(
      z.object({
        path: z.string().max(500),
        content: z.string().optional().default(''),
        isBinary: z.boolean().optional().default(false),
      }),
    )
    .max(3000),
  deletedPaths: z.array(z.string().max(500)).max(1000).optional(),
});

export async function loader({ request, params }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const files = await listProjectFiles(user.uid, params.id || '');

    return jsonOk({ files });
  });
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'PUT' && request.method.toUpperCase() !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    const parsed = filesSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid project files payload.');
    }

    const result = await syncProjectFiles(user.uid, params.id || '', parsed.data.files, parsed.data.deletedPaths || []);

    return jsonOk(result);
  });
}
