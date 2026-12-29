import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import { listAllUsers } from '~/lib/.server/data.server';
import { setUserAdminRole } from '~/lib/.server/firebase.server';

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(
    request,
    async () => {
      const users = await listAllUsers();

      return jsonOk({ users });
    },
    { adminOnly: true },
  );
}

const roleSchema = z.object({ uid: z.string().min(1).max(128), role: z.enum(['user', 'admin']) });

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST' && request.method.toUpperCase() !== 'PATCH') {
    throw new HttpError(405, 'Method not allowed');
  }

  return withUser(
    request,
    async (user) => {
      const parsed = roleSchema.safeParse(await readJson(request));

      if (!parsed.success) {
        throw new HttpError(400, 'Invalid role update.');
      }

      if (parsed.data.uid === user.uid && parsed.data.role !== 'admin') {
        throw new HttpError(400, 'You cannot remove your own admin role.');
      }

      await setUserAdminRole(parsed.data.uid, parsed.data.role);

      return jsonOk({ updated: true });
    },
    { adminOnly: true },
  );
}
