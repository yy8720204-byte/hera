import { HttpError } from './http.server';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/**
 * Best-effort in-memory fixed-window rate limiter keyed by uid + scope.
 * For multi-instance deployments, swap this for a shared store (e.g. Redis).
 */
export function enforceRateLimit(uid: string, scope: string, limit: number, windowMs = 60_000) {
  const key = `${scope}:${uid}`;
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });

    if (buckets.size > 5000) {
      for (const [entryKey, entry] of buckets) {
        if (entry.resetAt <= now) {
          buckets.delete(entryKey);
        }
      }
    }

    return;
  }

  if (bucket.count >= limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    throw new HttpError(429, `Too many requests. Please wait ${retryAfter}s and try again.`);
  }

  bucket.count++;
}

export function resetRateLimits() {
  buckets.clear();
}
