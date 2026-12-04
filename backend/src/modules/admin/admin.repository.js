import fs from 'node:fs';
import mongoose from 'mongoose';
import { User } from '../auth/user.model.js';
import { ConversionJob } from '../converter/conversion.model.js';
import { FileRecord } from '../storage/file.model.js';
import { DEFAULT_QUOTA_BYTES } from '../storage/storage.service.js';
import { publicIdFor } from './adminStore.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Admin governance queries (P1.4). MongoDB is the source of truth for the user
 * directory, conversion telemetry, and storage totals so console metrics survive
 * restarts. Every reader returns `null` when the database is unavailable so the
 * service layer can fall back to the in-memory engine for offline dev/tests.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVE_STATUSES = ['pending', 'processing'];

export function isAdminDbReady() {
  return mongoose.connection.readyState === 1;
}

function toObjectId(value) {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  return mongoose.isValidObjectId(String(value))
    ? new mongoose.Types.ObjectId(String(value))
    : null;
}

function iso(value) {
  return value ? new Date(value).toISOString() : null;
}

export function storedObjectExists(key) {
  if (!key || String(key).startsWith('memory:')) return false;
  try {
    return fs.existsSync(key);
  } catch {
    return false;
  }
}

function stageLabel(status) {
  if (status === 'completed') return 'Completed';
  if (status === 'failed') return 'Failed';
  if (status === 'cancelled') return 'Cancelled by user';
  if (status === 'processing') return 'Processing';
  return 'Queued';
}

function emptyConversions() {
  return { total: 0, completed: 0, failed: 0, active: 0 };
}

function buildUserRowFromDb(doc, conversions, files) {
  const internalId = String(doc._id);
  const counts = conversions || emptyConversions();
  const originalBytes = files?.originalBytes || 0;
  const outputBytes = files?.outputBytes || 0;
  const lastJobAt = counts.lastAt ? iso(counts.lastAt) : null;
  const lastLoginAt = iso(doc.lastLoginAt);
  const recentlyActive = Boolean(
    lastJobAt && Date.now() - new Date(lastJobAt).getTime() <= 30 * DAY_MS
  );

  return {
    publicId: publicIdFor(internalId),
    email: doc.email || null,
    name: doc.name || 'Registered User',
    avatarUrl: doc.avatarUrl || '',
    role: doc.role || 'registered',
    provider: doc.provider || 'google',
    status: doc.status || 'active',
    joinedAt: iso(doc.createdAt),
    lastLoginAt,
    suspendedAt: iso(doc.suspendedAt),
    suspendedReason: doc.suspendedReason || null,
    deletedAt: iso(doc.deletedAt),
    conversions: {
      total: counts.total || 0,
      completed: counts.completed || 0,
      failed: counts.failed || 0,
      active: counts.active || 0,
    },
    storageBytes: originalBytes + outputBytes,
    objectCount: (files?.originalCount || 0) + (files?.outputCount || 0),
    originalCount: files?.originalCount || 0,
    outputCount: files?.outputCount || 0,
    quotaBytes: DEFAULT_QUOTA_BYTES,
    lastActiveAt: lastJobAt || lastLoginAt,
    activity: recentlyActive ? 'active' : 'idle',
  };
}

function conversionGroupStage() {
  return {
    $group: {
      _id: '$userId',
      total: { $sum: 1 },
      completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
      active: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
      lastAt: { $max: '$createdAt' },
    },
  };
}

function fileRoleGroupStage() {
  return {
    $group: {
      _id: { id: '$userId', role: '$role' },
      count: { $sum: 1 },
      bytes: { $sum: '$sizeBytes' },
    },
  };
}

function fileMapFromRows(rows) {
  const map = new Map();
  for (const row of rows) {
    const id = String(row._id.id);
    const entry = map.get(id) || {
      originalCount: 0,
      outputCount: 0,
      originalBytes: 0,
      outputBytes: 0,
    };
    if (row._id.role === 'original') {
      entry.originalCount += row.count;
      entry.originalBytes += row.bytes;
    } else if (row._id.role === 'output') {
      entry.outputCount += row.count;
      entry.outputBytes += row.bytes;
    }
    map.set(id, entry);
  }
  return map;
}

/** Every registered user row with conversion and storage aggregates. */
export async function listDbUserRows() {
  if (!isAdminDbReady()) return null;
  try {
    const [docs, convRows, fileRows] = await Promise.all([
      User.find({}).lean(),
      ConversionJob.aggregate([{ $match: { userId: { $ne: null } } }, conversionGroupStage()]),
      FileRecord.aggregate([
        { $match: { userId: { $ne: null }, status: { $ne: 'deleted' } } },
        fileRoleGroupStage(),
      ]),
    ]);

    const convMap = new Map(convRows.map((row) => [String(row._id), row]));
    const fileMap = fileMapFromRows(fileRows);

    return docs.map((doc) => {
      const id = String(doc._id);
      return buildUserRowFromDb(doc, convMap.get(id), fileMap.get(id));
    });
  } catch (error) {
    logger.warn('Admin user directory read failed', { error: error.message });
    return null;
  }
}

/**
 * One user by hashed public id. Public ids are derived from the Mongo `_id`, so
 * the (small) directory is scanned to reverse the hash.
 */
export async function findDbUserByPublicId(publicId) {
  if (!isAdminDbReady() || !publicId) return null;
  try {
    const docs = await User.find({}).lean();
    const doc = docs.find((entry) => publicIdFor(String(entry._id)) === publicId);
    if (!doc) return null;

    const internalId = String(doc._id);
    const owner = toObjectId(internalId);
    const [convRows, fileRows] = await Promise.all([
      ConversionJob.aggregate([
        { $match: { userId: owner } },
        conversionGroupStage(),
      ]),
      FileRecord.aggregate([
        { $match: { userId: owner, status: { $ne: 'deleted' } } },
        fileRoleGroupStage(),
      ]),
    ]);

    const conv = convRows[0] || emptyConversions();
    const files = fileMapFromRows(fileRows).get(internalId);

    return { doc, internalId, row: buildUserRowFromDb(doc, conv, files) };
  } catch (error) {
    logger.warn('Admin user lookup failed', { publicId, error: error.message });
    return null;
  }
}

/** Owner directory keyed by internal id, used to attribute recorded jobs. */
export async function loadUserDirectory() {
  if (!isAdminDbReady()) return null;
  try {
    const docs = await User.find({}).lean();
    const map = new Map();
    for (const doc of docs) {
      const internalId = String(doc._id);
      map.set(internalId, {
        publicId: publicIdFor(internalId),
        name: doc.name || 'Registered User',
        email: doc.email || null,
        role: doc.role || 'registered',
      });
    }
    return map;
  } catch (error) {
    logger.warn('Admin owner directory read failed', { error: error.message });
    return null;
  }
}

/** Maps a stored conversion document to the in-memory job shape. */
export function recordToAdminJob(doc) {
  const summary = doc.summary || null;
  const verification = doc.verificationReport || null;
  const diagnostics = (verification?.errors || []).map((entry) =>
    typeof entry === 'string' ? { message: entry } : entry
  );
  const hasResult = Boolean(
    summary || verification || doc.processingDurationMs || ['completed', 'failed', 'cancelled'].includes(doc.status)
  );

  return {
    id: doc.jobId,
    originalFileName: doc.originalFileName,
    fileSizeBytes: doc.fileSizeBytes || 0,
    sourceFormat: doc.sourceFormat,
    targetFormat: doc.targetFormat,
    status: doc.status,
    progress: typeof doc.progress === 'number' ? doc.progress : (doc.status === 'completed' ? 100 : 0),
    stage: doc.stage || stageLabel(doc.status),
    userId: doc.userId ? String(doc.userId) : null,
    error: doc.errorMessage || null,
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    tempFilePath: doc.r2OriginalKey || null,
    originalDeletedAt: doc.originalDeletedAt || null,
    outputDeletedAt: doc.outputDeletedAt || null,
    request: {
      direction: doc.direction || null,
      mode: doc.conversionMode || 'normal',
      retryOf: doc.retryOf || null,
    },
    result: hasResult
      ? {
          durationMs: doc.processingDurationMs || 0,
          filename: summary?.outputFileName || null,
          sizeBytes: summary?.outputSizeBytes || 0,
          outputPath: doc.r2ConvertedKey || null,
          diagnostics,
          counts: summary?.counts || { fatal: 0, recoverable: 0, warnings: 0 },
          integrityScore: summary?.integrityScore ?? null,
          verification: verification
            ? {
                verified: Boolean(verification.verified),
                coveragePct: verification.supportedCoveragePct ?? 0,
                warnings: verification.warnings || [],
                errors: verification.errors || [],
              }
            : null,
        }
      : null,
  };
}

/** Recorded conversions, newest first, optionally for one owner. */
export async function listDbRecordedConversions(ownerId = null) {
  if (!isAdminDbReady()) return null;
  try {
    const query = { jobId: { $ne: null } };
    if (ownerId != null) {
      const owner = toObjectId(ownerId);
      if (!owner) return [];
      query.userId = owner;
    }
    const docs = await ConversionJob.find(query).sort({ createdAt: -1 }).lean();
    return docs.map(recordToAdminJob);
  } catch (error) {
    logger.warn('Admin conversion read failed', { error: error.message });
    return null;
  }
}

export async function findDbRecordedConversion(jobId) {
  if (!isAdminDbReady() || !jobId) return null;
  try {
    const doc = await ConversionJob.findOne({ jobId }).lean();
    return doc ? recordToAdminJob(doc) : null;
  } catch (error) {
    logger.warn('Admin conversion lookup failed', { jobId, error: error.message });
    return null;
  }
}

/** Aggregated stored-file usage across every owner. */
export async function dbStorageTotals() {
  if (!isAdminDbReady()) return null;
  try {
    const [rows, owners] = await Promise.all([
      FileRecord.aggregate([
        { $match: { status: { $ne: 'deleted' } } },
        { $group: { _id: '$role', count: { $sum: 1 }, bytes: { $sum: '$sizeBytes' } } },
      ]),
      FileRecord.distinct('userId', { status: { $ne: 'deleted' }, userId: { $ne: null } }),
    ]);

    const original = rows.find((row) => row._id === 'original') || { count: 0, bytes: 0 };
    const output = rows.find((row) => row._id === 'output') || { count: 0, bytes: 0 };

    return {
      objectCount: original.count + output.count,
      ownerCount: owners.length,
      originalBytes: original.bytes,
      outputBytes: output.bytes,
      usedBytes: original.bytes + output.bytes,
      quotaBytes: DEFAULT_QUOTA_BYTES,
    };
  } catch (error) {
    logger.warn('Admin storage aggregation failed', { error: error.message });
    return null;
  }
}
