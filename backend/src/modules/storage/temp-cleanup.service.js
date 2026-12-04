import { logger } from '../../core/logger/logger.service.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { countIncompleteConversions } from '../history/conversion.repository.js';
import { sweepTempStorage } from './cleanup.service.js';
import { sweepQuarantine } from './quarantine.service.js';
import {
  TEMP_CLEANUP_INTERVAL_MS,
  TEMP_FILE_MAX_AGE_MS,
  TEMP_STARTUP_GRACE_MS,
} from './storage.constants.js';

/**
 * Temporary storage maintenance (TRD §9.9).
 * Scheduled sweeps remove expired/orphaned temp files; startup recovery runs the
 * same sweep with a shorter grace window because the in-memory job registry is
 * empty after a restart. Active jobs and local-canonical files are never removed.
 */

/**
 * Paths the cleanup must keep:
 * - pending/processing jobs own their source and in-progress output;
 * - inactive jobs keep a local file only while no R2 copy exists for that role.
 */
export function collectProtectedTempPaths() {
  const protectedPaths = new Set();

  for (const job of jobManager.listAllJobs()) {
    const active = ['pending', 'processing'].includes(job.status);
    if (active) {
      if (job.tempFilePath) protectedPaths.add(job.tempFilePath);
      if (job.result?.outputPath) protectedPaths.add(job.result.outputPath);
      continue;
    }

    if (job.tempFilePath && !job.r2OriginalKey && !job.originalDeletedAt) {
      protectedPaths.add(job.tempFilePath);
    }
    if (job.result?.outputPath && !job.r2ConvertedKey && !job.outputDeletedAt) {
      protectedPaths.add(job.result.outputPath);
    }
  }

  return protectedPaths;
}

/** Periodic sweep: delete expired files that no live job still needs. */
export async function runTempCleanup({
  now = Date.now(),
  maxAgeMs = TEMP_FILE_MAX_AGE_MS,
  directory,
} = {}) {
  const summary = await sweepTempStorage({
    ...(directory ? { directory } : {}),
    maxAgeMs,
    protectedPaths: collectProtectedTempPaths(),
    now,
  });

  // Quarantined uploads follow the admin-configured retention window (TRD §12.2).
  const quarantine = await sweepQuarantine({ now });
  return { ...summary, quarantine };
}

/** Boot sweep: the in-memory registry is empty, so only a short grace protects uploads. */
export async function recoverTempStorage({
  now = Date.now(),
  graceMs = TEMP_STARTUP_GRACE_MS,
  directory,
} = {}) {
  const summary = await sweepTempStorage({
    ...(directory ? { directory } : {}),
    maxAgeMs: graceMs,
    protectedPaths: collectProtectedTempPaths(),
    now,
  });
  const incompleteJobs = await countIncompleteConversions();

  logger.info('Temporary storage recovery finished', { ...summary, incompleteJobs });
  return { ...summary, incompleteJobs };
}

let sweepTimer = null;

/** Starts the periodic temp cleanup worker (long-running server only). */
export function startTempCleanupWorker({ intervalMs = TEMP_CLEANUP_INTERVAL_MS } = {}) {
  if (sweepTimer) return false;

  const sweep = () => {
    runTempCleanup().catch((error) => {
      logger.warn('Temporary storage sweep failed', { error: error.message });
    });
  };

  sweep();
  sweepTimer = setInterval(sweep, intervalMs);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();
  logger.info('Temporary cleanup worker started', { intervalMs });
  return true;
}

export function stopTempCleanupWorker() {
  if (!sweepTimer) return false;
  clearInterval(sweepTimer);
  sweepTimer = null;
  return true;
}
