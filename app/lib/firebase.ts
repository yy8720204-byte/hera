import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

const env = import.meta.env as unknown as Record<string, string | undefined>;

export const firebaseConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** Firebase web config is public by design; secrets live only in server env variables. */
export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

let cachedAuth: Auth | null = null;

export function getFirebaseAuth(): Auth {
  if (!firebaseConfigured) {
    throw new Error(
      'Firebase is not configured. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_APP_ID (see .env.example).',
    );
  }

  if (!cachedAuth) {
    const app = getApps()[0] ?? initializeApp(firebaseConfig);
    cachedAuth = getAuth(app);

    const emulatorUrl = env.VITE_FIREBASE_AUTH_EMULATOR_URL;

    if (emulatorUrl) {
      connectAuthEmulator(cachedAuth, emulatorUrl, { disableWarnings: true });
    }
  }

  return cachedAuth;
}
