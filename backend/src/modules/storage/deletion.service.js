import fs from 'fs/promises';
import { r2Storage } from './cloudflare-r2.service.js';
import { isObjectKey } from './r2-keys.js';
import {
  listPendingDeletions,
  markFileDeleted,
  markFileDeletePending,
} from './file.repository.js';
import {
  DELETE_RETRY_BATCH_SIZE,
  DELETE_RETRY_INTERVAL_MS,
} from './storage.constants.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Controlled deletion (TRD §9.8, §9.12).
 * Bytes are removed first; file metadata is only marked deleted once the
 * storage layer confirms. A failed delete stays `delete_pending` and is retried
 * with capped backoff by the worker below (and on server startup).
 */

async function deleteBytes(key) {
  if (isObjectKey(key)) {
    await r2Storage.deleteFile(key);
    return;
  }
  try {
    await fs.unlink(key);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/**
 * Deletes one stored key.
 * Returns `{ status: 'deleted' }` only after confirmed removal; otherwise
 * `{ status: 'pending', error }` and the metadata row is scheduled for retry.
 */
export async function deleteStoredKeyControlled(key) {
  if (!key) return { status: 'deleted', skipped: true };

  try {
    await deleteBytes(key);
    await markFileDeleted(key);
    logger.info('Stored file deleted', { key });
    return { status: 'deleted' };
  } catch (error) {
    await markFileDeletePending(key, error.message);
    logger.warn('Stored file deletion pending retry', { key, error: error.message });
    return { status: 'pending', error: error.message };
  }
}

/** Retries due pending deletions in one batch. */
export async function retryPendingDeletions({
  now = new Date(),
  limit = DELETE_RETRY_BATCH_SIZE,
} = {}) {
  const rows = await listPendingDeletions(now, limit);
  const summary = { attempted: 0, deleted: 0, pending: 0 };

  for (const row of rows) {
    summary.attempted += 1;
    try {
      await deleteBytes(row.r2Key);
      await markFileDeleted(row.r2Key);
      summary.deleted += 1;
    } catch (error) {
      await markFileDeletePending(row.r2Key, error.message);
      summary.pending += 1;
      logger.warn('Deletion retry still failing', { key: row.r2Key, error: error.message });
    }
  }

  if (summary.attempted > 0) {
    logger.info('Deletion retry sweep finished', summary);
  }
  return summary;
}

let sweepTimer = null;

/** Starts the in-process retry worker (long-running server only). */
export function startDeletionRetryWorker({ intervalMs = DELETE_RETRY_INTERVAL_MS } = {}) {
  if (sweepTimer) return false;

  const sweep = () => {
    retryPendingDeletions().catch((error) => {
      logger.warn('Deletion retry sweep failed', { error: error.message });
    });
  };

  sweep();
  sweepTimer = setInterval(sweep, intervalMs);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();
  logger.info('Deletion retry worker started', { intervalMs });
  return true;
}

export function stopDeletionRetryWorker() {
  if (!sweepTimer) return false;
  clearInterval(sweepTimer);
  sweepTimer = null;
  return true;
}
