/**
 * Controlled-deletion retry policy (TRD §9.8, §9.12).
 * A failed R2 delete stays pending and is retried with capped exponential
 * backoff until R2 confirms the object is gone.
 */
export const DELETE_RETRY_BASE_MS = 30 * 1000;
export const DELETE_RETRY_MAX_MS = 60 * 60 * 1000;
export const DELETE_RETRY_INTERVAL_MS = 60 * 1000;
export const DELETE_RETRY_BATCH_SIZE = 25;

export function nextDeleteRetryAt(attempts, from = new Date()) {
  const count = Math.max(1, Number(attempts) || 1);
  const delay = Math.min(DELETE_RETRY_BASE_MS * 2 ** (count - 1), DELETE_RETRY_MAX_MS);
  return new Date(from.getTime() + delay);
}
