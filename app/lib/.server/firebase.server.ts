import { applicationDefault, cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { HttpError } from './http.server';

export interface HeraUser {
  uid: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  role: 'user' | 'admin';
  isAdmin: boolean;
}

export function isFirebaseEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
}

export function getFirebaseApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || (isFirebaseEmulator() ? 'hera-ai-local' : undefined);

  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    ? process.env.FIREBASE_SERVICE_ACCOUNT_JSON
    : process.env.FIREBASE_SERVICE_ACCOUNT_BASE64
      ? Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8')
      : undefined;

  if (rawServiceAccount) {
    return initializeApp({ credential: cert(JSON.parse(rawServiceAccount)), projectId });
  }

  if (isFirebaseEmulator()) {
    // Emulators accept any credentials when pointed at via FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST.
    return initializeApp({ projectId: projectId || 'hera-ai-local' });
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return initializeApp({ credential: applicationDefault(), projectId });
  }

  throw new HttpError(
    503,
    'Firebase is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON (or FIREBASE_SERVICE_ACCOUNT_BASE64 / GOOGLE_APPLICATION_CREDENTIALS), or start the Firebase emulators.',
  );
}

export function db() {
  return getFirestore(getFirebaseApp());
}

export { FieldValue, Timestamp };

interface EmulatorLookupResponse {
  users?: Array<{ localId: string; email?: string; displayName?: string; photoUrl?: string }>;
  error?: { message?: string };
}

async function verifyEmulatorToken(idToken: string): Promise<{ uid: string; email?: string; name?: string; picture?: string }> {
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;

  if (!authHost) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is not set');
  }

  let response: Response;

  try {
    response = await fetch(
      `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-api-key`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
  } catch {
    throw new HttpError(503, 'Authentication service is unavailable. Please try again.');
  }

  let data: EmulatorLookupResponse = {};

  try {
    data = (await response.json()) as EmulatorLookupResponse;
  } catch {
    // handled below as an invalid token
  }

  if (!response.ok || !data.users?.[0]) {
    throw new HttpError(401, 'Invalid authentication token.');
  }

  const account = data.users[0];

  return { uid: account.localId, email: account.email, name: account.displayName, picture: account.photoUrl };
}

async function verifyIdToken(idToken: string) {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    try {
      const decoded = await getAuth(getFirebaseApp()).verifyIdToken(idToken);

      return { uid: decoded.uid, email: decoded.email, name: decoded.name, picture: decoded.picture };
    } catch {
      return await verifyEmulatorToken(idToken);
    }
  }

  try {
    const decoded = await getAuth(getFirebaseApp()).verifyIdToken(idToken);

    return { uid: decoded.uid, email: decoded.email, name: decoded.name, picture: decoded.picture };
  } catch (error: any) {
    if (error?.code === 'auth/id-token-expired' || error?.code === 'auth/argument-error') {
      throw new HttpError(401, 'Your session has expired. Please sign in again.');
    }

    throw new HttpError(401, 'Invalid authentication token.');
  }
}

function adminEmails(): string[] {
  return (process.env.HERA_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Verifies the Firebase ID token from the Authorization header and ensures a user profile document exists.
 * Admin role comes from users/{uid}.role === 'admin' or the HERA_ADMIN_EMAILS allowlist.
 */
export async function requireUser(request: Request): Promise<HeraUser> {
  const header = request.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    throw new HttpError(401, 'Sign in required');
  }

  const identity = await verifyIdToken(token);
  const userRef = db().collection('users').doc(identity.uid);
  const snapshot = await userRef.get();
  const existing = snapshot.exists ? (snapshot.data() as Record<string, any>) : undefined;
  const email = (identity.email || existing?.email || '').toLowerCase() || null;
  const isAllowlistedAdmin = Boolean(email && adminEmails().includes(email));
  const storedRole = existing?.role === 'admin';
  const isAdmin = isAllowlistedAdmin || storedRole;

  if (existing?.status === 'suspended') {
    throw new HttpError(403, 'This account has been suspended. Contact an administrator.');
  }

  if (!existing) {
    await userRef.set({
      uid: identity.uid,
      email: identity.email || null,
      displayName: identity.name || null,
      photoUrl: identity.picture || null,
      role: isAdmin ? 'admin' : 'user',
      preferences: {},
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  if (isAllowlistedAdmin && existing && existing.role !== 'admin') {
    await userRef.set({ role: 'admin', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  return {
    uid: identity.uid,
    email,
    name: existing?.displayName || identity.name || null,
    picture: existing?.photoUrl || identity.picture || null,
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
  };
}

export async function setUserAdminRole(uid: string, role: 'user' | 'admin') {
  await db().collection('users').doc(uid).set({ role, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const auth = getAuth(getFirebaseApp());
  await auth.setCustomUserClaims(uid, { admin: role === 'admin' });
}
