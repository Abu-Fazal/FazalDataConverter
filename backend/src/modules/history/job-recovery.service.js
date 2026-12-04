import { ConversionJob } from '../converter/conversion.model.js';
import { config } from '../../core/config/backend.config.js';
import { logger } from '../../core/logger/logger.service.js';
import { isDbReady } from './conversion.repository.js';

/**
 * Durable job reconciliation (P5.1).
 *
 * A job only lives in memory inside the instance that created it. If that
 * process exits mid-conversion (restart, deploy, serverless reclaim) the stored
 * record would otherwise sit at `pending`/`processing` forever. This sweep
 * moves orphaned jobs to a truthful terminal state once their heartbeat is
 * stale, without touching jobs another live instance is still working on.
 */

const MIN_STALE_MS = 10 * 60 * 1000;

export function defaultStaleMs() {
  return Math.max(config.jobTimeoutSeconds * 2, MIN_STALE_MS / 1000) * 1000;
}

export async function reconcileStaleJobs({ staleMs = defaultStaleMs(), now = Date.now() } = {}) {
  if (!isDbReady()) return { reconciled: 0 };

  const cutoff = new Date(now - staleMs);
  try {
    const result = await ConversionJob.updateMany(
      {
        status: { $in: ['pending', 'processing'] },
        $or: [
          { lastHeartbeatAt: { $ne: null, $lt: cutoff } },
          { lastHeartbeatAt: null, updatedAt: { $lt: cutoff } },
        ],
      },
      {
        $set: {
          status: 'failed',
          stage: 'Failed',
          finishedAt: new Date(now),
          errorMessage:
            'The conversion was interrupted before it finished (server restart or timeout). Please retry.',
        },
      },
    );

    const reconciled = result.modifiedCount || 0;
    if (reconciled > 0) {
      logger.warn('Reconciled stale conversion jobs', { reconciled, staleMs });
    }
    return { reconciled };
  } catch (error) {
    logger.warn('Stale conversion reconciliation failed', { error: error.message });
    return { reconciled: 0 };
  }
}
