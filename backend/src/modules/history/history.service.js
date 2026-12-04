import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault } from '../storage/storage.service.js';
import { storageStatsForUser } from '../storage/file.repository.js';
import {
  jobToHistoryEntry,
  listRecordedEntries,
  saveConversion,
  canPersistOwner,
} from './conversion.repository.js';
import { MAX_SAVED_RECORDS } from './history.constants.js';

/**
 * DB-backed conversion history (P1.3).
 * Recorded conversions come from MongoDB; live progress for in-flight jobs is
 * overlaid from the in-memory job manager. When the database is unavailable
 * everything falls back to the in-memory manager so offline dev still works.
 */

export const HISTORY_STATUSES = [
  'all',
  'completed',
  'failed',
  'active',
  'pending',
  'processing',
  'cancelled',
];

export const HISTORY_DIRECTIONS = [
  'all',
  'excel-json',
  'json-excel',
  'excel-bson',
  'bson-excel',
  'js-extract',
];

export function defaultHistoryQuery(overrides = {}) {
  return {
    page: 1,
    limit: 25,
    status: 'all',
    direction: 'all',
    search: '',
    sort: 'newest',
    ...overrides,
  };
}

const ACTIVE_STATUSES = ['pending', 'processing'];

function liveAvailability(job) {
  const originalAvailable =
    !job.originalDeletedAt &&
    Boolean(job.r2OriginalKey || (job.tempFilePath && fileVault.has(job.tempFilePath)));

  let outputAvailable = false;
  if (!job.outputDeletedAt && job.result) {
    if (job.r2ConvertedKey) outputAvailable = true;
    else if (job.result.outputPath) outputAvailable = fileVault.has(job.result.outputPath);
    else outputAvailable = job.result.payload != null;
  }

  return { originalAvailable, outputAvailable };
}

/** In-memory job mapped to a public entry with vault-backed availability. */
export function historyEntryFromJob(job) {
  return { ...jobToHistoryEntry(job), ...liveAvailability(job) };
}

function liveOverlay(job, entry) {
  const verification = job.result?.verification;

  return {
    status: job.status,
    progress: job.progress,
    stage: job.stage,
    updatedAt: job.updatedAt,
    error: job.error || entry.error,
    outputFileName: job.result?.filename || entry.outputFileName,
    outputSizeBytes: job.result?.sizeBytes ?? entry.outputSizeBytes,
    verification: verification
      ? { verified: Boolean(verification.verified), coveragePct: verification.coveragePct ?? 0 }
      : entry.verification,
    ...liveAvailability(job),
  };
}

/** Full, unfiltered entry list for one owner (DB + live overlay). */
export async function collectHistoryEntries(userId) {
  // Jobs refused by the history/quota limits never become saved records.
  const memoryJobs = jobManager.listJobs(userId).filter((job) => job.saved !== false);
  const recorded = await listRecordedEntries(userId);

  if (recorded === null) {
    return memoryJobs.map(historyEntryFromJob);
  }

  const live = new Map(memoryJobs.map((job) => [job.id, job]));
  const seen = new Set();

  const entries = recorded.map((entry) => {
    const job = live.get(entry.id);
    if (!job) return entry;
    seen.add(entry.id);
    return { ...entry, ...liveOverlay(job, entry) };
  });

  // In-flight jobs whose write has not landed yet must still show up.
  for (const [id, job] of live) {
    if (!seen.has(id) && ACTIVE_STATUSES.includes(job.status)) {
      entries.push(historyEntryFromJob(job));
    }
  }

  return entries;
}

export function applyHistoryQuery(entries, query = defaultHistoryQuery()) {
  let result = entries;

  if (query.status !== 'all') {
    result = result.filter((entry) =>
      query.status === 'active'
        ? ACTIVE_STATUSES.includes(entry.status)
        : entry.status === query.status
    );
  }

  if (query.direction && query.direction !== 'all') {
    result = result.filter((entry) => entry.direction === query.direction);
  }

  const search = String(query.search || '').trim().toLowerCase();
  if (search) {
    result = result.filter((entry) =>
      String(entry.originalFileName || '').toLowerCase().includes(search)
    );
  }

  const direction = query.sort === 'oldest' ? 1 : -1;
  return [...result].sort((a, b) => {
    const left = new Date(a.createdAt || 0).getTime();
    const right = new Date(b.createdAt || 0).getTime();
    return direction * (left - right);
  });
}

export function paginateEntries(entries, query = defaultHistoryQuery()) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 25);
  const start = (page - 1) * limit;
  return entries.slice(start, start + limit);
}

export function summarizeEntries(entries, storage) {
  const total = entries.length;
  const completed = entries.filter((entry) => entry.status === 'completed').length;
  const failed = entries.filter((entry) => entry.status === 'failed').length;
  const active = entries.filter((entry) => ACTIVE_STATUSES.includes(entry.status)).length;
  const verified = entries.filter(
    (entry) => entry.status === 'completed' && entry.verification?.verified
  ).length;

  const weekly = [];
  const now = new Date();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(now);
    day.setUTCDate(day.getUTCDate() - offset);
    const key = day.toISOString().slice(0, 10);
    weekly.push({
      date: key,
      count: entries.filter((entry) => String(entry.createdAt).slice(0, 10) === key).length,
    });
  }

  return {
    total,
    completed,
    failed,
    active,
    successRate: total > 0 ? Math.round((completed / total) * 1000) / 10 : 0,
    verificationRate: completed > 0 ? Math.round((verified / completed) * 1000) / 10 : 100,
    weekly,
    storage,
  };
}

/** Vault usage in this process wins; otherwise the stored metadata is used. */
export async function historyStorage(userId) {
  const vault = fileVault.statsForOwner(userId);
  if (vault.objectCount > 0) return vault;
  const stored = await storageStatsForUser(userId);
  return stored || vault;
}

export async function loadHistory(userId, query = defaultHistoryQuery()) {
  const entries = await collectHistoryEntries(userId);
  const storage = await historyStorage(userId);
  const stats = { ...summarizeEntries(entries, storage), historyLimit: MAX_SAVED_RECORDS };

  const filtered = applyHistoryQuery(entries, query);
  const data = paginateEntries(filtered, query);

  return {
    data,
    stats,
    pagination: {
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.max(1, Number(query.limit) || 25),
      total: filtered.length,
      totalPages: Math.ceil(filtered.length / Math.max(1, Number(query.limit) || 25)),
    },
  };
}

export async function accountHistorySummary(userId) {
  const entries = await collectHistoryEntries(userId);
  const storage = await historyStorage(userId);
  const stats = summarizeEntries(entries, storage);
  return {
    historyCount: stats.total,
    historyLimit: MAX_SAVED_RECORDS,
    completedCount: stats.completed,
    storage,
  };
}

/** Durable write helper used by the converter routes and worker. */
export async function persistJob(job) {
  // Jobs whose save was refused by capacity limits must never become records.
  if (!job || job.saved === false || !canPersistOwner(job.userId)) return null;
  return saveConversion(job);
}
