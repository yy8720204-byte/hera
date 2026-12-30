import type { ActionFunctionArgs, LoaderFunctionArgs } from '@remix-run/node';
import { z } from 'zod';
import { HttpError, jsonOk, readJson, withUser } from '~/lib/.server/http.server';
import { db } from '~/lib/.server/firebase.server';

const now = () => new Date().toISOString();

interface SkillRecord {
  id: string;
  name: string;
  description: string;
  category: string;
  prompt: string;
  enabled: boolean;
  builtIn?: boolean;
  createdAt: string;
}

function collection(uid: string) {
  return db().collection('users').doc(uid).collection('skills');
}

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const snap = await collection(user.uid).orderBy('createdAt', 'desc').limit(100).get();
    const skills: SkillRecord[] = snap.docs.map((doc) => {
      const data = doc.data();

      return {
        id: doc.id,
        name: data.name || '',
        description: data.description || '',
        category: data.category || 'Custom',
        prompt: data.prompt || '',
        enabled: data.enabled !== false,
        createdAt: data.createdAt?.toDate?.().toISOString?.() || data.createdAt || now(),
      };
    });

    return jsonOk({ skills });
  });
}

const skillSchema = z.object({
  intent: z.enum(['create', 'update', 'delete']),
  id: z.string().max(64).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  category: z.string().trim().max(40).optional(),
  prompt: z.string().trim().min(1).max(4000).optional(),
  enabled: z.boolean().optional(),
  importJson: z.string().max(10000).optional(),
});

export async function action({ request }: ActionFunctionArgs) {
  if (request.method.toUpperCase() !== 'POST') {
    throw new HttpError(405, 'Method not allowed');
  }

  return withUser(request, async (user) => {
    const parsed = skillSchema.safeParse(await readJson(request));

    if (!parsed.success) {
      throw new HttpError(400, 'Invalid skill payload.');
    }

    const body = parsed.data;
    const ref = collection(user.uid);

    if (body.intent === 'create') {
      let payload = {
        name: body.name,
        description: body.description,
        category: body.category,
        prompt: body.prompt,
      };

      if (body.importJson) {
        try {
          const imported = JSON.parse(body.importJson);
          payload = {
            name: String(imported.name || '').trim() || body.name || '',
            description: String(imported.description || '').trim(),
            category: String(imported.category || 'Imported').trim(),
            prompt: String(imported.prompt || '').trim(),
          };
        } catch {
          throw new HttpError(400, 'Imported skill is not valid JSON.');
        }
      }

      if (!payload.name || !payload.prompt) {
        throw new HttpError(400, 'Skill name and prompt are required.');
      }

      const doc = ref.doc();
      const record = {
        ...payload,
        enabled: true,
        builtIn: false,
        createdAt: now(),
      };
      await doc.set(record);

      return jsonOk({ skill: { id: doc.id, ...record, createdAt: now() } });
    }

    if (!body.id) {
      throw new HttpError(400, 'Skill id is required.');
    }

    const target = ref.doc(body.id);
    const snap = await target.get();

    if (!snap.exists) {
      throw new HttpError(404, 'Skill not found.');
    }

    if (body.intent === 'delete') {
      await target.delete();

      return jsonOk({ deleted: true });
    }

    const patch: Record<string, unknown> = {};

    if (body.enabled !== undefined) {
      patch.enabled = body.enabled;
    }

    if (body.name !== undefined) {
      patch.name = body.name;
    }

    if (body.description !== undefined) {
      patch.description = body.description;
    }

    if (body.category !== undefined) {
      patch.category = body.category;
    }

    if (body.prompt !== undefined) {
      patch.prompt = body.prompt;
    }

    await target.set(patch, { merge: true });

    return jsonOk({ updated: true });
  });
}
