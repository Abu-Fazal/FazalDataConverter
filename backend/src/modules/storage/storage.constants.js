/**
 * Controlled-deletion retry policy (TRD §9.8, §9.12).
 * A failed R2 delete stays pending and is retried with capped exponential
 * backoff until R2 confirms the object is gone.
 */
export const DELETE_RETRY_BASE_MS = 30 * 1000;
export const DELETE_RETRY_MAX_MS = 60 * 60 * 1000;
export const DELETE_RETRY_INTERVAL_MS = 60 * 1000;
export const DELETE_RETRY_BATCH_SIZE = 25;

/**
 * Temporary processing storage policy (TRD §9.9).
 * Files are only removed once they are older than the max age and no live job
 * still references them; startup recovery uses a shorter grace window because
 * the in-memory job registry is empty after a restart.
 */
export const TEMP_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
export const TEMP_FILE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
export const TEMP_STARTUP_GRACE_MS = 10 * 60 * 1000;

export function nextDeleteRetryAt(attempts, from = new Date()) {
  const count = Math.max(1, Number(attempts) || 1);
  const delay = Math.min(DELETE_RETRY_BASE_MS * 2 ** (count - 1), DELETE_RETRY_MAX_MS);
  return new Date(from.getTime() + delay);
}
