import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import {
  getAdminOverview,
  getSystemSettings,
  listAllProjects,
  listAllUsers,
  recordAdminLog,
  setUserStatus,
  updateSystemSettings,
} from '~/lib/.server/data.server';
import { setUserAdminRole } from '~/lib/.server/firebase.server';

const adminOnly = { adminOnly: true } as const;

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(
    request,
    async () => {
      const [users, projects, overview, settings] = await Promise.all([
        listAllUsers(),
        listAllProjects(),
        getAdminOverview(),
        getSystemSettings(),
      ]);

      return jsonOk({ users, projects, overview, settings });
    },
    adminOnly,
  );
}

const actionSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('setRole'), uid: z.string().min(1).max(128), role: z.enum(['user', 'admin']) }),
  z.object({
    intent: z.literal('setStatus'),
    uid: z.string().min(1).max(128),
    status: z.enum(['active', 'suspended']),
  }),
  z.object({
    intent: z.literal('updateSettings'),
    appName: z.string().min(1).max(60).optional(),
    enabledProviders: z.array(z.enum(['openai', 'anthropic', 'google', 'groq', 'openrouter', 'ollama'])).optional(),
    maintenanceMode: z.boolean().optional(),
    registrationOpen: z.boolean().optional(),
  }),
]);

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST' && request.method.toUpperCase() !== 'PATCH') {
    throw new HttpError(405, 'Method not allowed');
  }

  return withUser(
    request,
    async (admin) => {
      const raw = await readJson<Record<string, any>>(request);

      // Backwards-compatible with the previous flat { uid, role } payload.
      const parsed = actionSchema.safeParse(raw?.intent ? raw : raw?.uid ? { intent: 'setRole', ...raw } : raw);

      if (!parsed.success) {
        throw new HttpError(400, 'Invalid admin action.');
      }

      const body = parsed.data;

      if (body.intent === 'setRole') {
        if (body.uid === admin.uid && body.role !== 'admin') {
          throw new HttpError(400, 'You cannot remove your own admin role.');
        }

        await setUserAdminRole(body.uid, body.role);
        await recordAdminLog(admin.uid, 'setRole', body.uid, `role=${body.role}`);

        return jsonOk({ updated: true });
      }

      if (body.intent === 'setStatus') {
        if (body.uid === admin.uid && body.status === 'suspended') {
          throw new HttpError(400, 'You cannot suspend your own account.');
        }

        await setUserStatus(body.uid, body.status);
        await recordAdminLog(admin.uid, 'setStatus', body.uid, `status=${body.status}`);

        return jsonOk({ updated: true });
      }

      const patch: Parameters<typeof updateSystemSettings>[0] = {};

      if (body.appName !== undefined) {
        patch.appName = body.appName;
      }

      if (body.enabledProviders !== undefined) {
        patch.enabledProviders = body.enabledProviders;
      }

      if (body.maintenanceMode !== undefined) {
        patch.maintenanceMode = body.maintenanceMode;
      }

      if (body.registrationOpen !== undefined) {
        patch.registrationOpen = body.registrationOpen;
      }

      const settings = await updateSystemSettings(patch);
      await recordAdminLog(admin.uid, 'updateSettings', 'system/settings', Object.keys(patch).join(','));

      return jsonOk({ settings });
    },
    adminOnly,
  );
}
