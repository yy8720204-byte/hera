import { db, FieldValue } from './firebase.server';
import { HttpError } from './http.server';
import { decryptSecret, encryptSecret, lastFour } from './crypto.server';
import { isIgnoredProjectPath } from '~/utils/projectFiles';

export { isIgnoredProjectPath };

export type ProviderKind = 'openai' | 'anthropic' | 'google' | 'groq' | 'openrouter' | 'ollama';

export const PROVIDER_KINDS: ProviderKind[] = ['openai', 'anthropic', 'google', 'groq', 'openrouter', 'ollama'];

export interface ProjectRecord {
  id: string;
  ownerUid: string;
  name: string;
  description: string;
  providerId: string | null;
  model: string | null;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFile {
  path: string;
  content: string;
  isBinary: boolean;
}

export interface StoredMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string;
}

export interface PublicProvider {
  id: string;
  provider: ProviderKind;
  label: string;
  last4: string | null;
  baseUrl: string | null;
  models: string[];
  isValidated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderSecret {
  id: string;
  provider: ProviderKind;
  label: string;
  apiKey: string | null;
  baseUrl: string | null;
  models: string[];
}

export interface UsageRecord {
  id: string;
  projectId: string | null;
  provider: string;
  model: string;
  kind: 'chat' | 'enhancer';
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  status: 'ok' | 'error' | 'aborted';
  error?: string | null;
  createdAt: string;
}

const now = () => new Date().toISOString();

export function assertId(id: string | undefined, label = 'id'): string {
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    throw new HttpError(400, `Invalid ${label}`);
  }

  return id;
}

function cleanName(value: unknown, fallback = 'Untitled project'): string {
  const raw = typeof value === 'string' ? value.trim() : '';

  if (!raw) {
    return fallback;
  }

  return raw.slice(0, 80);
}

function cleanDescription(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 500) : '';
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

function toProject(id: string, data: FirebaseFirestore.DocumentData): ProjectRecord {
  return {
    id,
    ownerUid: data.ownerUid,
    name: data.name || 'Untitled project',
    description: data.description || '',
    providerId: data.providerId || null,
    model: data.model || null,
    fileCount: data.fileCount || 0,
    createdAt: data.createdAt || now(),
    updatedAt: data.updatedAt || data.createdAt || now(),
  };
}

export async function listProjects(uid: string): Promise<ProjectRecord[]> {
  /*
   * Filter only on ownerUid and sort in memory: a Firestore `where` + `orderBy` needs a
   * composite index that a fresh self-hosted Firebase project may not have deployed yet.
   */
  const snap = await db().collection('projects').where('ownerUid', '==', uid).limit(200).get();

  return snap.docs
    .map((doc) => toProject(doc.id, doc.data()))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

export async function createProject(
  uid: string,
  input: { name?: unknown; description?: unknown },
): Promise<ProjectRecord> {
  const ref = db().collection('projects').doc();
  const timestamp = now();
  const record: ProjectRecord & { createdAt: string; updatedAt: string } = {
    id: ref.id,
    ownerUid: uid,
    name: cleanName(input.name, 'New project'),
    description: cleanDescription(input.description),
    providerId: null,
    model: null,
    fileCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  await ref.set({ ...record, createdAt: FieldValue.serverTimestamp() });

  // Use ISO strings for all timestamps after creation to keep sorting simple and portable.
  await ref.update({ createdAt: timestamp, updatedAt: timestamp });

  return record;
}

async function projectRef(uid: string, projectId: string) {
  assertId(projectId, 'project id');

  const ref = db().collection('projects').doc(projectId);
  const snap = await ref.get();

  if (!snap.exists) {
    throw new HttpError(404, 'Project not found');
  }

  const data = snap.data() as FirebaseFirestore.DocumentData;

  // Do not reveal whether another user's project exists.
  if (data.ownerUid !== uid) {
    throw new HttpError(404, 'Project not found');
  }

  return { ref, data };
}

export async function getProject(uid: string, projectId: string): Promise<ProjectRecord> {
  const { ref, data } = await projectRef(uid, projectId);

  return toProject(ref.id, data);
}

export async function updateProject(
  uid: string,
  projectId: string,
  patch: { name?: unknown; description?: unknown; providerId?: unknown; model?: unknown },
): Promise<ProjectRecord> {
  const { ref } = await projectRef(uid, projectId);
  const update: Record<string, unknown> = { updatedAt: now() };

  if (patch.name !== undefined) {
    update.name = cleanName(patch.name, 'Untitled project');
  }

  if (patch.description !== undefined) {
    update.description = cleanDescription(patch.description);
  }

  if (patch.providerId !== undefined) {
    if (patch.providerId === null || patch.providerId === '') {
      update.providerId = null;
    } else {
      const providerId = assertId(String(patch.providerId), 'provider id');
      const providerSnap = await db().collection('users').doc(uid).collection('providers').doc(providerId).get();

      if (!providerSnap.exists) {
        throw new HttpError(400, 'Provider not found');
      }

      update.providerId = providerId;
    }
  }

  if (patch.model !== undefined) {
    update.model = patch.model === null || patch.model === '' ? null : String(patch.model).trim().slice(0, 120);
  }

  await ref.update(update);

  const snap = await ref.get();

  return toProject(ref.id, snap.data()!);
}

async function deleteCollection(path: FirebaseFirestore.CollectionReference) {
  // Delete in chunks; files/messages subcollections are typically small.
  while (true) {
    const snap = await path.limit(400).get();

    if (snap.empty) {
      return;
    }

    const batch = db().batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

export async function deleteProject(uid: string, projectId: string): Promise<void> {
  const { ref } = await projectRef(uid, projectId);
  await deleteCollection(ref.collection('files'));
  await deleteCollection(ref.collection('messages'));
  await deleteCollection(ref.collection('versions'));
  await ref.delete();
}

/* ------------------------------------------------------------------ */
/* Project files                                                       */
/* ------------------------------------------------------------------ */

const MAX_FILES = 2000;
const MAX_FILE_BYTES = 900_000;
const MAX_TOTAL_BYTES = 8_000_000;

function fileDocId(path: string): string {
  return encodeURIComponent(path);
}

export async function listProjectFiles(uid: string, projectId: string): Promise<StoredFile[]> {
  const { ref } = await projectRef(uid, projectId);
  const snap = await ref.collection('files').orderBy('path', 'asc').get();

  return snap.docs.map((doc) => {
    const data = doc.data();

    return { path: data.path, content: data.content || '', isBinary: Boolean(data.isBinary) };
  });
}

export async function syncProjectFiles(
  uid: string,
  projectId: string,
  files: StoredFile[],
  deletedPaths: string[] = [],
): Promise<{ fileCount: number }> {
  const { ref } = await projectRef(uid, projectId);

  const cleanFiles: StoredFile[] = [];
  let totalBytes = 0;

  for (const file of files) {
    const path = typeof file.path === 'string' ? file.path.replace(/^\.\//, '') : '';

    if (isIgnoredProjectPath(path)) {
      continue;
    }

    const content = typeof file.content === 'string' ? file.content : '';
    const bytes = Buffer.byteLength(content, 'utf8');

    if (bytes > MAX_FILE_BYTES) {
      continue;
    }

    totalBytes += bytes;

    if (totalBytes > MAX_TOTAL_BYTES || cleanFiles.length >= MAX_FILES) {
      break;
    }

    cleanFiles.push({ path, content, isBinary: Boolean(file.isBinary) });
  }

  const existing = await ref.collection('files').select('path').get();
  const existingPaths = new Set(existing.docs.map((doc) => doc.data().path as string));
  const nextPaths = new Set(cleanFiles.map((file) => file.path));
  const toDelete = new Set(
    deletedPaths
      .filter((path) => typeof path === 'string')
      .map((path) => path.replace(/^\.\//, ''))
      .concat([...existingPaths].filter((path) => !nextPaths.has(path))),
  );

  const operations: Array<{ type: 'set' | 'delete'; path: string; data?: FirebaseFirestore.DocumentData }> = [];

  for (const file of cleanFiles) {
    operations.push({
      type: 'set',
      path: file.path,
      data: { path: file.path, content: file.content, isBinary: file.isBinary, updatedAt: now() },
    });
  }

  for (const path of toDelete) {
    if (!nextPaths.has(path)) {
      operations.push({ type: 'delete', path });
    }
  }

  // Firestore allows at most 500 writes per batch; use 400 for headroom.
  for (let i = 0; i < operations.length; i += 400) {
    const batch = db().batch();

    for (const op of operations.slice(i, i + 400)) {
      const docRef = ref.collection('files').doc(fileDocId(op.path));

      if (op.type === 'set') {
        batch.set(docRef, op.data!);
      } else {
        batch.delete(docRef);
      }
    }

    await batch.commit();
  }

  await ref.update({ fileCount: nextPaths.size, updatedAt: now() });

  return { fileCount: nextPaths.size };
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

export async function listMessages(uid: string, projectId: string): Promise<StoredMessage[]> {
  const { ref } = await projectRef(uid, projectId);
  const snap = await ref.collection('messages').orderBy('index', 'asc').limit(500).get();

  return snap.docs.map((doc) => {
    const data = doc.data();

    return { role: data.role, content: data.content, createdAt: data.createdAt } as StoredMessage;
  });
}

export async function saveMessages(
  uid: string,
  projectId: string,
  messages: StoredMessage[],
): Promise<{ count: number }> {
  const { ref } = await projectRef(uid, projectId);

  if (!Array.isArray(messages)) {
    throw new HttpError(400, 'messages must be an array');
  }

  const cleaned = messages
    .slice(-400)
    .filter(
      (message) =>
        message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string',
    )
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 400_000),
      createdAt: typeof message.createdAt === 'string' ? message.createdAt : now(),
    }));

  const existing = await ref.collection('messages').get();
  const timestamp = now();

  for (let i = 0; i < cleaned.length; i += 400) {
    const batch = db().batch();

    if (i === 0) {
      existing.docs.forEach((doc) => batch.delete(doc.ref));
    }

    cleaned.slice(i, i + 400).forEach((message) => {
      const docRef = ref.collection('messages').doc();
      batch.set(docRef, { ...message, index: i + cleaned.indexOf(message), savedAt: timestamp });
    });

    await batch.commit();
  }

  if (cleaned.length === 0 && existing.size > 0) {
    const batch = db().batch();
    existing.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }

  await ref.update({ updatedAt: now() });

  return { count: cleaned.length };
}

/* ------------------------------------------------------------------ */
/* Providers (BYOK)                                                    */
/* ------------------------------------------------------------------ */

function toPublicProvider(id: string, data: FirebaseFirestore.DocumentData): PublicProvider {
  return {
    id,
    provider: data.provider,
    label: data.label || data.provider,
    last4: data.last4 || null,
    baseUrl: data.baseUrl || null,
    models: Array.isArray(data.models) ? data.models : [],
    isValidated: Boolean(data.isValidated),
    createdAt: data.createdAt || now(),
    updatedAt: data.updatedAt || now(),
  };
}

export async function listProviders(uid: string): Promise<PublicProvider[]> {
  const snap = await db().collection('users').doc(uid).collection('providers').orderBy('createdAt', 'asc').get();

  return snap.docs.map((doc) => toPublicProvider(doc.id, doc.data()));
}

export async function saveProvider(
  uid: string,
  input: { provider: ProviderKind; label?: string; apiKey?: string | null; baseUrl?: string | null; models?: string[] },
  existingId?: string,
): Promise<PublicProvider> {
  const col = db().collection('users').doc(uid).collection('providers');
  const ref = existingId ? col.doc(assertId(existingId, 'provider id')) : col.doc();
  const existingSnap = existingId ? await ref.get() : undefined;
  const existing = existingSnap?.exists ? existingSnap.data() : undefined;
  const timestamp = now();
  const update: Record<string, unknown> = {
    provider: input.provider,
    label: (input.label || input.provider).trim().slice(0, 60) || input.provider,
    baseUrl: input.baseUrl || null,
    models: Array.isArray(input.models) ? input.models.slice(0, 500) : existing?.models || [],
    isValidated: true,
    lastValidatedAt: timestamp,
    updatedAt: timestamp,
  };

  if (input.apiKey) {
    update.apiKeyCiphertext = encryptSecret(input.apiKey);
    update.last4 = lastFour(input.apiKey);
  }

  if (!existing) {
    update.createdAt = timestamp;
  }

  await ref.set(update, { merge: true });

  const saved = await ref.get();

  return toPublicProvider(ref.id, saved.data()!);
}

export async function deleteProvider(uid: string, providerId: string): Promise<void> {
  const ref = db().collection('users').doc(uid).collection('providers').doc(assertId(providerId, 'provider id'));
  await ref.delete();

  const userRef = db().collection('users').doc(uid);
  const snap = await userRef.get();
  const data = snap.data();

  if (data?.defaultProviderId === providerId) {
    await userRef.set({ defaultProviderId: null, defaultModel: null }, { merge: true });
  }

  // Clear project overrides pointing at the deleted provider.
  const projects = await db()
    .collection('projects')
    .where('ownerUid', '==', uid)
    .where('providerId', '==', providerId)
    .get();

  if (!projects.empty) {
    const batch = db().batch();
    projects.docs.forEach((doc) => batch.update(doc.ref, { providerId: null, model: null, updatedAt: now() }));
    await batch.commit();
  }
}

export async function getProviderSecret(uid: string, providerId: string): Promise<ProviderSecret> {
  const ref = db().collection('users').doc(uid).collection('providers').doc(assertId(providerId, 'provider id'));
  const snap = await ref.get();

  if (!snap.exists) {
    throw new HttpError(404, 'Provider not found');
  }

  const data = snap.data()!;
  let apiKey: string | null = null;

  if (data.apiKeyCiphertext) {
    try {
      apiKey = decryptSecret(data.apiKeyCiphertext);
    } catch {
      throw new HttpError(
        400,
        'The saved API key for this provider could not be decrypted. Re-enter the key in Provider Settings (the server encryption key may have changed).',
      );
    }
  }

  return {
    id: ref.id,
    provider: data.provider,
    label: data.label || data.provider,
    apiKey,
    baseUrl: data.baseUrl || null,
    models: Array.isArray(data.models) ? data.models : [],
  };
}

export async function updateProviderModels(uid: string, providerId: string, models: string[]): Promise<void> {
  await db()
    .collection('users')
    .doc(uid)
    .collection('providers')
    .doc(providerId)
    .set({ models: models.slice(0, 500), updatedAt: now() }, { merge: true });
}

/* ------------------------------------------------------------------ */
/* User profile / preferences                                          */
/* ------------------------------------------------------------------ */

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: 'user' | 'admin';
  status?: 'active' | 'suspended';
  defaultProviderId: string | null;
  defaultModel: string | null;
  preferences: Record<string, unknown>;
  createdAt: string;
}

export async function getProfile(uid: string): Promise<UserProfile> {
  const ref = db().collection('users').doc(uid);
  const snap = await ref.get();
  const data = snap.data() || {};

  return {
    uid,
    email: data.email || null,
    displayName: data.displayName || null,
    role: data.role === 'admin' ? 'admin' : 'user',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    defaultProviderId: data.defaultProviderId || null,
    defaultModel: data.defaultModel || null,
    preferences: data.preferences || {},
    createdAt: data.createdAt?.toDate?.().toISOString?.() || data.createdAt || now(),
  };
}

export async function updateProfile(
  uid: string,
  patch: { displayName?: unknown; defaultProviderId?: unknown; defaultModel?: unknown; preferences?: unknown },
): Promise<UserProfile> {
  const update: Record<string, unknown> = { updatedAt: now() };

  if (patch.displayName !== undefined) {
    update.displayName = typeof patch.displayName === 'string' ? patch.displayName.trim().slice(0, 80) : null;
  }

  if (patch.defaultProviderId !== undefined) {
    if (patch.defaultProviderId === null || patch.defaultProviderId === '') {
      update.defaultProviderId = null;
    } else {
      const providerId = assertId(String(patch.defaultProviderId), 'provider id');
      const snap = await db().collection('users').doc(uid).collection('providers').doc(providerId).get();

      if (!snap.exists) {
        throw new HttpError(400, 'Provider not found');
      }

      update.defaultProviderId = providerId;
    }
  }

  if (patch.defaultModel !== undefined) {
    update.defaultModel =
      patch.defaultModel === null || patch.defaultModel === '' ? null : String(patch.defaultModel).slice(0, 120);
  }

  if (patch.preferences !== undefined && typeof patch.preferences === 'object' && patch.preferences !== null) {
    update.preferences = JSON.parse(JSON.stringify(patch.preferences)).constructor === Object ? patch.preferences : {};
  }

  await db().collection('users').doc(uid).set(update, { merge: true });

  return getProfile(uid);
}

/* ------------------------------------------------------------------ */
/* Usage logs                                                          */
/* ------------------------------------------------------------------ */

export async function addUsageLog(uid: string, input: Omit<UsageRecord, 'id' | 'createdAt'>): Promise<void> {
  const record = {
    uid,
    ...input,
    createdAt: now(),
  };

  await db().collection('usageLogs').add(record);
}

export async function listUsageLogs(uid: string, limit = 100): Promise<UsageRecord[]> {
  // Same reason as listProjects: avoid a composite-index requirement on fresh projects.
  const snap = await db().collection('usageLogs').where('uid', '==', uid).limit(Math.min(limit, 200)).get();

  return snap.docs
    .sort((a, b) => String(b.data().createdAt || '').localeCompare(String(a.data().createdAt || '')))
    .map((doc) => {
      const data = doc.data();

      return {
        id: doc.id,
        projectId: data.projectId || null,
        provider: data.provider,
        model: data.model,
        kind: data.kind,
        promptTokens: data.promptTokens ?? null,
        completionTokens: data.completionTokens ?? null,
        totalTokens: data.totalTokens ?? null,
        status: data.status,
        error: data.error || null,
        createdAt: data.createdAt,
      } as UsageRecord;
    });
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export async function listAllUsers(): Promise<
  Array<{
    uid: string;
    email: string | null;
    displayName: string | null;
    role: string;
    createdAt: string;
    projectCount: number;
  }>
> {
  const snap = await db().collection('users').orderBy('createdAt', 'desc').limit(200).get();
  const users = await Promise.all(
    snap.docs.map(async (doc) => {
      const data = doc.data();
      const count = await db().collection('projects').where('ownerUid', '==', doc.id).count().get();

      return {
        uid: doc.id,
        email: data.email || null,
        displayName: data.displayName || null,
        role: data.role === 'admin' ? 'admin' : 'user',
        status: data.status === 'suspended' ? 'suspended' : 'active',
        createdAt: data.createdAt?.toDate?.().toISOString?.() || data.createdAt || now(),
        projectCount: count.data().count,
      };
    }),
  );

  return users;
}

/* ------------------------------------------------------------------ */
/* Admin: real aggregate analytics, management & activity logs         */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    admins: number;
    totalProjects: number;
    projectsToday: number;
    totalGenerations: number;
    failedGenerations: number;
    successRate: number;
  };
  providerUsage: Array<{ provider: string; count: number; errors: number }>;
  modelUsage: Array<{ model: string; count: number }>;
  dailyUsage: Array<{ date: string; count: number; errors: number }>;
  recentUsers: Array<{
    uid: string;
    email: string | null;
    displayName: string | null;
    role: string;
    status: string;
    createdAt: string;
  }>;
  recentProjects: Array<{
    id: string;
    name: string;
    ownerUid: string;
    ownerEmail: string | null;
    fileCount: number;
    createdAt: string;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    adminUid: string;
    action: string;
    target: string;
    result: string;
    createdAt: string;
  }>;
  recentFailures: Array<{
    id: string;
    provider: string;
    model: string;
    kind: string;
    error: string | null;
    createdAt: string;
  }>;
  systemHealth: { database: 'ok' | 'error'; encryptionConfigured: boolean; firestoreProject: string | null };
}

function isoDate(value: any): string {
  return value?.toDate?.().toISOString?.() || value || now();
}

export async function recordAdminLog(adminUid: string, action: string, target: string, result: string): Promise<void> {
  await db().collection('adminLogs').add({
    adminUid,
    action,
    target,
    result,
    createdAt: now(),
  });
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const [usersSnap, projectsSnap, usageSnap, logsSnap] = await Promise.all([
    db().collection('users').limit(500).get(),
    db().collection('projects').limit(1000).get(),
    db().collection('usageLogs').limit(1000).get(),
    db().collection('adminLogs').limit(100).get(),
  ]);

  const users: Array<Record<string, any>> = usersSnap.docs.map((doc) => ({
    uid: doc.id,
    ...(doc.data() as Record<string, any>),
  }));
  const projects: Array<Record<string, any>> = projectsSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Record<string, any>),
  }));
  const usage: Array<Record<string, any>> = usageSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Record<string, any>),
  }));
  const logs: Array<Record<string, any>> = logsSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as Record<string, any>),
  }));

  const today = new Date().toISOString().slice(0, 10);
  const providerMap = new Map<string, { count: number; errors: number }>();
  const modelMap = new Map<string, number>();
  const dailyMap = new Map<string, { count: number; errors: number }>();

  for (const log of usage) {
    const provider = String(log.provider || 'unknown');
    const model = String(log.model || 'unknown');
    const date = String(isoDate(log.createdAt)).slice(0, 10);
    const failed = log.status === 'error' || Boolean(log.error);

    const p = providerMap.get(provider) || { count: 0, errors: 0 };
    p.count += 1;

    if (failed) {
      p.errors += 1;
    }

    providerMap.set(provider, p);

    modelMap.set(model, (modelMap.get(model) || 0) + 1);

    const d = dailyMap.get(date) || { count: 0, errors: 0 };
    d.count += 1;

    if (failed) {
      d.errors += 1;
    }

    dailyMap.set(date, d);
  }

  const failures = usage.filter((log) => log.status === 'error' || Boolean(log.error));
  const totalGenerations = usage.length;
  const userEmailByUid = new Map(users.map((u) => [u.uid, u.email || null]));

  return {
    stats: {
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.status !== 'suspended').length,
      suspendedUsers: users.filter((u) => u.status === 'suspended').length,
      admins: users.filter((u) => u.role === 'admin').length,
      totalProjects: projects.length,
      projectsToday: projects.filter((p) => String(isoDate(p.createdAt)).slice(0, 10) === today).length,
      totalGenerations,
      failedGenerations: failures.length,
      successRate:
        totalGenerations > 0 ? Math.round(((totalGenerations - failures.length) / totalGenerations) * 100) : 100,
    },
    providerUsage: [...providerMap.entries()]
      .map(([provider, value]) => ({ provider, ...value }))
      .sort((a, b) => b.count - a.count),
    modelUsage: [...modelMap.entries()]
      .map(([model, count]) => ({ model, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20),
    dailyUsage: [...dailyMap.entries()]
      .map(([date, value]) => ({ date, ...value }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14),
    recentUsers: users
      .sort((a, b) => String(isoDate(b.createdAt)).localeCompare(String(isoDate(a.createdAt))))
      .slice(0, 10)
      .map((u) => ({
        uid: u.uid,
        email: u.email || null,
        displayName: u.displayName || null,
        role: u.role === 'admin' ? 'admin' : 'user',
        status: u.status === 'suspended' ? 'suspended' : 'active',
        createdAt: isoDate(u.createdAt),
      })),
    recentProjects: projects
      .sort((a, b) => String(isoDate(b.updatedAt)).localeCompare(String(isoDate(a.updatedAt))))
      .slice(0, 10)
      .map((p) => ({
        id: p.id,
        name: p.name || 'Untitled',
        ownerUid: p.ownerUid || '',
        ownerEmail: userEmailByUid.get(p.ownerUid || '') || null,
        fileCount: Number(p.fileCount || 0),
        createdAt: isoDate(p.createdAt),
        updatedAt: isoDate(p.updatedAt),
      })),
    recentActivity: logs
      .sort((a, b) => String(isoDate(b.createdAt)).localeCompare(String(isoDate(a.createdAt))))
      .slice(0, 20)
      .map((log) => ({
        id: log.id,
        adminUid: log.adminUid || '',
        action: log.action || '',
        target: log.target || '',
        result: log.result || '',
        createdAt: isoDate(log.createdAt),
      })),
    recentFailures: failures
      .sort((a, b) => String(isoDate(b.createdAt)).localeCompare(String(isoDate(a.createdAt))))
      .slice(0, 10)
      .map((log) => ({
        id: log.id,
        provider: String(log.provider || 'unknown'),
        model: String(log.model || 'unknown'),
        kind: String(log.kind || ''),
        error: log.error ? String(log.error).slice(0, 240) : null,
        createdAt: isoDate(log.createdAt),
      })),
    systemHealth: {
      database: 'ok',
      encryptionConfigured: Boolean(process.env.HERA_ENCRYPTION_KEY),
      firestoreProject: process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || null,
    },
  };
}

export async function listAllProjects(): Promise<
  Array<{
    id: string;
    name: string;
    description?: string;
    ownerUid: string;
    ownerEmail: string | null;
    fileCount: number;
    createdAt: string;
    updatedAt: string;
  }>
> {
  const [projectsSnap, usersSnap] = await Promise.all([
    db().collection('projects').limit(1000).get(),
    db().collection('users').limit(500).get(),
  ]);
  const emailByUid = new Map(usersSnap.docs.map((doc) => [doc.id, doc.data()?.email || null]));

  return projectsSnap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name || 'Untitled',
        description: data.description || '',
        ownerUid: data.ownerUid || '',
        ownerEmail: emailByUid.get(data.ownerUid || '') || null,
        fileCount: Number(data.fileCount || 0),
        createdAt: isoDate(data.createdAt),
        updatedAt: isoDate(data.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function setUserStatus(uid: string, status: 'active' | 'suspended'): Promise<void> {
  await db().collection('users').doc(uid).set({ status, updatedAt: now() }, { merge: true });
}

export interface SystemSettings {
  appName: string;
  enabledProviders: string[];
  maintenanceMode: boolean;
  registrationOpen: boolean;
  updatedAt: string;
}

export async function getSystemSettings(): Promise<SystemSettings> {
  const snap = await db().collection('system').doc('settings').get();
  const data = snap.data() || {};

  return {
    appName: data.appName || 'Hera AI',
    enabledProviders: Array.isArray(data.enabledProviders)
      ? data.enabledProviders
      : ['openai', 'anthropic', 'google', 'groq', 'openrouter', 'ollama'],
    maintenanceMode: Boolean(data.maintenanceMode),
    registrationOpen: data.registrationOpen !== false,
    updatedAt: isoDate(data.updatedAt),
  };
}

export async function updateSystemSettings(
  patch: Partial<Pick<SystemSettings, 'appName' | 'enabledProviders' | 'maintenanceMode' | 'registrationOpen'>>,
): Promise<SystemSettings> {
  const ref = db().collection('system').doc('settings');
  await ref.set({ ...patch, updatedAt: now() }, { merge: true });

  return getSystemSettings();
}
