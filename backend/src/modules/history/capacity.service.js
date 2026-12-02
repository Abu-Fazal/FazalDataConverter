import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault, DEFAULT_QUOTA_BYTES } from '../storage/storage.service.js';
import { storageStatsForUser } from '../storage/file.repository.js';
import { canPersistOwner, countRecorded } from './conversion.repository.js';
import { MAX_SAVED_RECORDS } from './history.constants.js';

/**
 * Registered User capacity rules (TRD §9.7): at most MAX_SAVED_RECORDS saved
 * conversions and 1 GB of combined original + output storage. When a limit is
 * full the conversion still runs; only the save is skipped. Nothing is deleted
 * automatically to make room.
 */

export const CAPACITY_REASONS = {
  HISTORY_LIMIT: 'HISTORY_LIMIT',
  STORAGE_QUOTA: 'STORAGE_QUOTA',
};

const CAPACITY_MESSAGES = {
  [CAPACITY_REASONS.HISTORY_LIMIT]: `You have reached the ${MAX_SAVED_RECORDS}-record saved history limit. This conversion will still run, but it will not be saved until you delete an older history record.`,
  [CAPACITY_REASONS.STORAGE_QUOTA]:
    'Your 1 GB storage quota is full. This conversion will still run, but its files will not be saved permanently until you free space.',
};

export function capacityMessage(reason) {
  return reason ? CAPACITY_MESSAGES[reason] || null : null;
}

/** Only registered accounts (real user ObjectIds) have persistent capacity. */
export function canTrackCapacity(userId) {
  return canPersistOwner(userId);
}

export async function userUsage(userId) {
  const stored = await storageStatsForUser(userId);
  const storage = stored || fileVault.statsForOwner(userId);
  const savedCount = await countRecorded(userId);
  const historyCount =
    savedCount ?? jobManager.listJobs(userId).filter((job) => job.saved !== false).length;

  const quotaBytes = storage.quotaBytes || DEFAULT_QUOTA_BYTES;
  const usedBytes = storage.usedBytes || 0;

  return {
    historyCount,
    historyLimit: MAX_SAVED_RECORDS,
    historyFull: historyCount >= MAX_SAVED_RECORDS,
    usedBytes,
    quotaBytes,
    remainingBytes: Math.max(0, quotaBytes - usedBytes),
    storageFull: usedBytes >= quotaBytes,
  };
}

/**
 * Decides whether a new conversion may be saved permanently.
 * `incomingBytes` is the source file size (or any extra bytes about to be stored).
 */
export async function evaluateSaveCapacity(userId, incomingBytes = 0) {
  const usage = await userUsage(userId);
  const bytes = Math.max(0, Number(incomingBytes) || 0);

  let reason = null;
  if (usage.historyFull) {
    reason = CAPACITY_REASONS.HISTORY_LIMIT;
  } else if (usage.usedBytes + bytes > usage.quotaBytes) {
    reason = CAPACITY_REASONS.STORAGE_QUOTA;
  }

  return {
    saved: reason === null,
    reason,
    message: capacityMessage(reason),
    usage,
  };
}

/** Flattened response shape for converter APIs. */
export function capacityPayload(result) {
  if (!result) return null;
  return {
    saved: result.saved,
    reason: result.reason,
    message: result.message,
    historyCount: result.usage.historyCount,
    historyLimit: result.usage.historyLimit,
    usedBytes: result.usage.usedBytes,
    quotaBytes: result.usage.quotaBytes,
  };
}
