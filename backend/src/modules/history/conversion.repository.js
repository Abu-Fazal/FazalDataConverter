import fs from 'node:fs';
import mongoose from 'mongoose';
import { logger } from '../../core/logger/logger.service.js';
import { ConversionJob } from '../converter/conversion.model.js';
import { isObjectKey } from '../storage/r2-keys.js';
import { MAX_SAVED_RECORDS } from './history.constants.js';

/**
 * Conversion history persistence (P1.3). The `conversions` collection is the
 * durable source of truth for registered users; the in-memory job manager only
 * holds live progress until the process exits.
 */

export function isDbReady() {
  return mongoose.connection.readyState === 1;
}

export function toObjectId(value) {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  return mongoose.isValidObjectId(String(value))
    ? new mongoose.Types.ObjectId(String(value))
    : null;
}

/** Only Registered Users (real ObjectId accounts) get permanent history. */
export function canPersistOwner(userId) {
  return Boolean(toObjectId(userId));
}

function storedObjectExists(key) {
  if (!key || String(key).startsWith('memory:')) return false;
  // R2 objects live remotely; the deletedAt flags are the source of truth.
  if (isObjectKey(key)) return true;
  try {
    return fs.existsSync(key);
  } catch {
    return false;
  }
}

function iso(value) {
  return value ? new Date(value).toISOString() : null;
}

function stageLabel(status) {
  if (status === 'completed') return 'Completed';
  if (status === 'failed') return 'Failed';
  if (status === 'cancelled') return 'Cancelled by user';
  if (status === 'processing') return 'Processing';
  return 'Queued';
}

/** Maps an in-memory job to the public history entry shape. */
export function jobToHistoryEntry(job) {
  const summary = job.result || {};
  const counts = summary.counts || {};
  const verification = summary.verification || null;

  return {
    id: job.id,
    originalFileName: job.originalFileName,
    fileSizeBytes: job.fileSizeBytes,
    sourceFormat: job.sourceFormat,
    targetFormat: job.targetFormat,
    direction: job.request?.direction || null,
    mode: job.request?.mode || 'normal',
    status: job.status,
    progress: job.progress,
    stage: job.stage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    durationMs: summary.durationMs || 0,
    sheetCount: summary.sheetCount ?? null,
    rowCount: summary.rowCount ?? null,
    cellCount: summary.cellCount ?? null,
    outputFileName: summary.filename || null,
    outputSizeBytes: summary.sizeBytes || 0,
    originalAvailable: !job.originalDeletedAt && Boolean(job.r2OriginalKey || job.tempFilePath),
    outputAvailable: !job.outputDeletedAt && Boolean(job.r2ConvertedKey || job.result),
    verification: verification
      ? { verified: Boolean(verification.verified), coveragePct: verification.coveragePct ?? 0 }
      : null,
    integrityScore: summary.integrityScore ?? null,
    diagnosticsCount: summary.diagnostics?.length || 0,
    counts: {
      fatal: counts.fatal || 0,
      recoverable: counts.recoverable || 0,
      warnings: counts.warnings || 0,
    },
    error: job.error || null,
    retryOf: job.request?.retryOf || null,
  };
}

/** Maps a stored conversion document to the same public history entry shape. */
export function recordToHistoryEntry(doc) {
  const summary = doc.summary || {};
  const counts = summary.counts || {};
  const verification = doc.verificationReport || {};
  const finalStatus = ['completed', 'failed', 'cancelled'].includes(doc.status);

  return {
    id: doc.jobId,
    originalFileName: doc.originalFileName,
    fileSizeBytes: doc.fileSizeBytes || 0,
    sourceFormat: doc.sourceFormat,
    targetFormat: doc.targetFormat,
    direction: doc.direction || null,
    mode: doc.conversionMode || 'normal',
    status: doc.status,
    progress: typeof doc.progress === 'number' ? doc.progress : (doc.status === 'completed' ? 100 : 0),
    stage: doc.stage || stageLabel(doc.status),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    durationMs: doc.processingDurationMs || 0,
    sheetCount: summary.sheetCount ?? null,
    rowCount: summary.rowCount ?? null,
    cellCount: summary.cellCount ?? null,
    outputFileName: summary.outputFileName || null,
    outputSizeBytes: summary.outputSizeBytes || 0,
    originalAvailable: !doc.originalDeletedAt && storedObjectExists(doc.r2OriginalKey),
    outputAvailable: !doc.outputDeletedAt && storedObjectExists(doc.r2ConvertedKey),
    verification: finalStatus
      ? { verified: Boolean(verification.verified), coveragePct: verification.supportedCoveragePct ?? 0 }
      : null,
    integrityScore: summary.integrityScore ?? null,
    diagnosticsCount: summary.diagnosticsCount || 0,
    counts: {
      fatal: counts.fatal || 0,
      recoverable: counts.recoverable || 0,
      warnings: counts.warnings || 0,
    },
    error: doc.errorMessage || null,
    retryOf: doc.retryOf || null,
  };
}

/** Normalises an in-memory job into the fields stored in `conversions`. */
export function jobToRecord(job) {
  const summary = job.result || {};
  const counts = summary.counts || {};
  const verification = summary.verification || null;

  return {
    originalFileName: job.originalFileName,
    sourceFormat: job.sourceFormat,
    targetFormat: job.targetFormat,
    direction: job.request?.direction || null,
    conversionMode: job.request?.mode === 'workbook' ? 'workbook' : 'normal',
    fileSizeBytes: job.fileSizeBytes || 0,
    status: job.status,
    progress: typeof job.progress === 'number' ? job.progress : 0,
    stage: job.stage || 'Queued',
    startedAt: job.startedAt ? new Date(job.startedAt) : null,
    finishedAt: job.finishedAt ? new Date(job.finishedAt) : null,
    lastHeartbeatAt: job.lastHeartbeatAt ? new Date(job.lastHeartbeatAt) : null,
    r2OriginalKey: job.r2OriginalKey || job.tempFilePath || null,
    r2ConvertedKey: job.r2ConvertedKey || job.result?.outputPath || null,
    processingDurationMs: summary.durationMs || 0,
    summary: job.result
      ? {
          outputFileName: summary.filename || null,
          outputSizeBytes: summary.sizeBytes || 0,
          sheetCount: summary.sheetCount ?? null,
          rowCount: summary.rowCount ?? null,
          cellCount: summary.cellCount ?? null,
          integrityScore: summary.integrityScore ?? null,
          diagnosticsCount: summary.diagnostics?.length || 0,
          counts: {
            fatal: counts.fatal || 0,
            recoverable: counts.recoverable || 0,
            warnings: counts.warnings || 0,
          },
        }
      : null,
    verificationReport: {
      verified: Boolean(verification?.verified),
      supportedCoveragePct: verification?.coveragePct ?? 0,
      warnings: verification?.warnings || [],
      errors: verification?.errors || [],
    },
    errorMessage: job.error || null,
    retryOf: job.request?.retryOf || null,
    idempotencyKey: job.request?.idempotencyKey || null,
    ...(job.originalDeletedAt ? { originalDeletedAt: new Date(job.originalDeletedAt) } : {}),
    ...(job.outputDeletedAt ? { outputDeletedAt: new Date(job.outputDeletedAt) } : {}),
  };
}

/** Number of saved conversion records for one owner (null when DB is down). */
export async function countRecorded(userId) {
  if (!isDbReady()) return null;
  const owner = toObjectId(userId);
  if (!owner) return null;

  try {
    return await ConversionJob.countDocuments({ userId: owner });
  } catch (error) {
    logger.warn('Conversion history count failed', { error: error.message });
    return null;
  }
}

/**
 * Upserts one conversion (create, progress finalise, cancel, delete flags).
 * A new record is refused once the owner holds MAX_SAVED_RECORDS; updates to an
 * already saved job still land (TRD §9.7). The caller keeps running the job.
 */
export async function saveConversion(job) {
  if (!isDbReady() || !job?.id) return null;
  const userId = toObjectId(job.userId);
  if (!userId) return null;

  try {
    const existing = await ConversionJob.exists({ jobId: job.id });
    if (!existing) {
      const saved = await ConversionJob.countDocuments({ userId });
      if (saved >= MAX_SAVED_RECORDS) {
        logger.info('Conversion history limit reached; record not saved', {
          jobId: job.id,
          userId: String(userId),
          limit: MAX_SAVED_RECORDS,
        });
        return null;
      }
    }

    return await ConversionJob.findOneAndUpdate(
      { jobId: job.id },
      { $set: { ...jobToRecord(job), userId } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    logger.warn('Conversion history write failed', { jobId: job.id, error: error.message });
    return null;
  }
}

/**
 * Every recorded conversion for the owner, newest first.
 * Returns `null` when the database is unavailable so callers can fall back to
 * the in-memory job manager.
 */
export async function listRecordedEntries(userId) {
  if (!isDbReady()) return null;
  const owner = toObjectId(userId);
  if (!owner) return null;

  try {
    const docs = await ConversionJob.find({ userId: owner }).sort({ createdAt: -1 }).lean();
    return docs.map(recordToHistoryEntry);
  } catch (error) {
    logger.warn('Conversion history read failed', { error: error.message });
    return null;
  }
}

export async function findRecordedByJobId(jobId) {
  if (!isDbReady() || !jobId) return null;
  try {
    return await ConversionJob.findOne({ jobId }).lean();
  } catch (error) {
    logger.warn('Conversion lookup failed', { jobId, error: error.message });
    return null;
  }
}

/** Durable idempotency lookup: one conversion per owner + request key. */
export async function findRecordedByIdempotencyKey(userId, idempotencyKey) {
  if (!isDbReady() || !idempotencyKey) return null;
  const owner = toObjectId(userId);
  if (!owner) return null;

  try {
    return await ConversionJob.findOne({ userId: owner, idempotencyKey }).lean();
  } catch (error) {
    logger.warn('Idempotency lookup failed', { error: error.message });
    return null;
  }
}

export async function deleteRecordedByJobId(jobId, userId) {
  if (!isDbReady() || !jobId) return 0;
  const owner = toObjectId(userId);
  if (!owner) return 0;
  try {
    const result = await ConversionJob.deleteOne({ jobId, userId: owner });
    return result.deletedCount || 0;
  } catch (error) {
    logger.warn('Conversion history delete failed', { jobId, error: error.message });
    return 0;
  }
}

export async function deleteInactiveRecorded(userId) {
  if (!isDbReady()) return 0;
  const owner = toObjectId(userId);
  if (!owner) return 0;
  try {
    const result = await ConversionJob.deleteMany({
      userId: owner,
      status: { $in: ['completed', 'failed', 'cancelled'] },
    });
    return result.deletedCount || 0;
  } catch (error) {
    logger.warn('Conversion history clear failed', { error: error.message });
    return 0;
  }
}

export async function deleteAllRecorded(userId) {
  if (!isDbReady()) return 0;
  const owner = toObjectId(userId);
  if (!owner) return 0;
  const result = await ConversionJob.deleteMany({ userId: owner });
  return result.deletedCount || 0;
}

export async function markOriginalDeleted(jobId) {
  if (!isDbReady() || !jobId) return null;
  try {
    return await ConversionJob.findOneAndUpdate(
      { jobId },
      { $set: { originalDeletedAt: new Date() } },
      { new: true }
    );
  } catch (error) {
    logger.warn('Original-deletion flag write failed', { jobId, error: error.message });
    return null;
  }
}

export async function markOutputDeleted(jobId) {
  if (!isDbReady() || !jobId) return null;
  try {
    return await ConversionJob.findOneAndUpdate(
      { jobId },
      { $set: { outputDeletedAt: new Date() } },
      { new: true }
    );
  } catch (error) {
    logger.warn('Output-deletion flag write failed', { jobId, error: error.message });
    return null;
  }
}

/**
 * Cancels a stored job that no longer has a live in-memory counterpart (for
 * example after a cold start on another serverless instance). Only active
 * records transition, so a completed/failed job can never be rewritten.
 */
export async function markRecordedCancelled(jobId, userId = null) {
  if (!isDbReady() || !jobId) return null;
  const filter = { jobId, status: { $in: ['pending', 'processing'] } };
  const owner = toObjectId(userId);
  if (owner) filter.userId = owner;

  try {
    return await ConversionJob.findOneAndUpdate(
      filter,
      {
        $set: {
          status: 'cancelled',
          stage: 'Cancelled by user',
          finishedAt: new Date(),
          errorMessage: null,
        },
      },
      { new: true },
    ).lean();
  } catch (error) {
    logger.warn('Recorded conversion cancel failed', { jobId, error: error.message });
    return null;
  }
}

/**
 * Startup recovery probe (TRD §9.9): counts conversions left pending/processing
 * after a restart. Stale ones are reconciled at boot by `job-recovery.service`.
 */
export async function countIncompleteConversions() {
  if (!isDbReady()) return 0;
  try {
    return await ConversionJob.countDocuments({ status: { $in: ['pending', 'processing'] } });
  } catch (error) {
    logger.warn('Incomplete conversion probe failed', { error: error.message });
    return 0;
  }
}
