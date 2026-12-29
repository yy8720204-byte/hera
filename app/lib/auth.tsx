import { useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { firebaseConfigured, getFirebaseAuth } from './firebase';

export interface AuthState {
  user: User | null;
  loading: boolean;
  configured: boolean;
}

/** Subscribes to Firebase Auth state. Safe during SSR (starts in loading state and resolves in an effect). */
export function useAuthUser(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, loading: true, configured: firebaseConfigured });

  useEffect(() => {
    if (!firebaseConfigured) {
      setState({ user: null, loading: false, configured: false });

      return;
    }

    let unsubscribe = () => {};

    // Completes Google sign-in when the browser was redirected back on mobile.
    getRedirectResult(getFirebaseAuth()).catch(() => undefined);

    try {
      unsubscribe = onAuthStateChanged(
        getFirebaseAuth(),
        (user) => setState({ user, loading: false, configured: true }),
        () => setState({ user: null, loading: false, configured: true }),
      );
    } catch {
      setState({ user: null, loading: false, configured: false });
    }

    return () => unsubscribe();
  }, []);

  return state;
}

export async function getFreshIdToken(forceRefresh = false): Promise<string> {
  const auth = getFirebaseAuth();
  const user = auth.currentUser;

  if (!user) {
    throw new Error('You are signed out. Please sign in again.');
  }

  return user.getIdToken(forceRefresh);
}

/** Real Firebase Google sign-in (enable Google in Firebase Console → Authentication → Sign-in method). */
export async function signInWithGoogle(): Promise<void> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();

  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    await signInWithRedirect(auth, provider);

    return;
  }

  await signInWithPopup(auth, provider);
}

export async function signOutUser() {
  if (firebaseConfigured) {
    await firebaseSignOut(getFirebaseAuth()).catch(() => undefined);
  }
}

/** Fetch wrapper that attaches the Firebase ID token; refreshes it once on 401. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const send = async (forceRefresh: boolean) => {
    const token = await getFreshIdToken(forceRefresh);
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${token}`);

    if (init.body && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }

    return fetch(input, { ...init, headers });
  };

  let response = await send(false);

  if (response.status === 401) {
    response = await send(true);
  }

  return response;
}

export async function apiJson<T = Record<string, any>>(input: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(input, init);
  let data: any = {};

  try {
    data = await response.json();
  } catch {
    // non-JSON response
  }

  if (!response.ok || data?.ok === false) {
    throw new Error(data?.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}
