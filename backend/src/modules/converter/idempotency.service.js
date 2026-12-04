/**
 * Request-level idempotency for job creation (P5.2).
 *
 * A client that retries POST /jobs (double click, flaky network) can send an
 * `Idempotency-Key` header and get the same job back instead of a duplicate
 * conversion. The cache is per-process with a short TTL; registered users also
 * get a durable check through the unique `{userId, idempotencyKey}` index.
 */

const TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 1000;

const cache = new Map();

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

function cacheKey(scope, key) {
  return `${scope}|${key}`;
}

/** Owner scope: account id when signed in, otherwise the session id. */
export function idempotencyScope(req) {
  if (req.userId) return `user:${req.userId}`;
  return `session:${req.sessionID || req.session?.id || 'anonymous'}`;
}

/** Returns `{ key, valid }`; a missing header is valid and yields `key: null`. */
export function parseIdempotencyKey(req) {
  const raw = typeof req.get === 'function' ? req.get('Idempotency-Key') : null;
  if (!raw) return { key: null, valid: true };
  const key = String(raw).trim();
  return { key, valid: IDEMPOTENCY_KEY_PATTERN.test(key) };
}

function prune(now) {
  for (const [entryKey, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(entryKey);
  }
  while (cache.size > MAX_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
}

export function rememberIdempotentJob(scope, key, jobId, { now = Date.now() } = {}) {
  if (!scope || !key || !jobId) return;
  prune(now);
  cache.set(cacheKey(scope, key), { jobId, expiresAt: now + TTL_MS });
}

export function recallIdempotentJob(scope, key, { now = Date.now() } = {}) {
  if (!scope || !key) return null;
  prune(now);
  const entry = cache.get(cacheKey(scope, key));
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(cacheKey(scope, key));
    return null;
  }
  return entry.jobId;
}

/** Test helper; production entries expire on their own. */
export function clearIdempotencyCache() {
  cache.clear();
}
