import { redactSecrets } from './crypto.server';
import { requireUser, type HeraUser } from './firebase.server';

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function jsonResponse(body: unknown, status: number): Response {
  /*
   * Remix's Node adapter installs its own fetch/Response globals, which do not
   * implement the static Response.json() helper. Build the response manually.
   */
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function jsonOk<T extends Record<string, unknown>>(data: T = {} as T, status = 200): Response {
  return jsonResponse({ ok: true, ...data }, status);
}

export function jsonError(status: number, error: string): Response {
  return jsonResponse({ ok: false, error }, status);
}

export function logServerError(context: string, error: unknown) {
  const message = error instanceof Error ? error.stack || error.message : String(error);

  // Server-side only; never logged to the browser.
  console.error(`[Hera] ${context}: ${redactSecrets(message)}`);
}

/** Wraps an authenticated API handler with uniform error handling and secret redaction. */
export async function withUser(
  request: Request,
  handler: (user: HeraUser) => Promise<Response>,
  options?: { adminOnly?: boolean },
): Promise<Response> {
  try {
    const user = await requireUser(request);

    if (options?.adminOnly && !user.isAdmin) {
      return jsonError(403, 'Admin access required');
    }

    return await handler(user);
  } catch (error) {
    if (error instanceof HttpError) {
      return jsonError(error.status, error.message);
    }

    logServerError('api', error);

    return jsonError(500, 'Something went wrong while processing the request.');
  }
}

/** Like withUser, but for unauthenticated endpoints that still need safe error mapping. */
export async function publicHandler(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof HttpError) {
      return jsonError(error.status, error.message);
    }

    logServerError('api', error);

    return jsonError(500, 'Something went wrong while processing the request.');
  }
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

export function assertMethod(request: Request, ...methods: string[]) {
  if (!methods.includes(request.method.toUpperCase())) {
    throw new HttpError(405, 'Method not allowed');
  }
}
