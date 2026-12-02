import mongoose from 'mongoose';
import { logger } from '../../core/logger/logger.service.js';
import { FileRecord } from './file.model.js';
import { DEFAULT_QUOTA_BYTES } from './storage.service.js';

/**
 * File metadata persistence (P1.3). Rows describe stored originals/outputs and
 * survive restarts; physical bytes still live in the temp vault until P2 moves
 * them to Cloudflare R2.
 */

export function isFileDbReady() {
  return mongoose.connection.readyState === 1;
}

export function toOwnerObjectId(value) {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  return mongoose.isValidObjectId(String(value))
    ? new mongoose.Types.ObjectId(String(value))
    : null;
}

export async function saveFileRecord({
  userId,
  conversionId = null,
  role,
  r2Key,
  sizeBytes = 0,
  mimeType = 'application/octet-stream',
  checksumSha256 = null,
  status = 'stored',
}) {
  if (!isFileDbReady() || !r2Key) return null;
  const owner = toOwnerObjectId(userId);
  if (!owner) return null;

  try {
    return await FileRecord.findOneAndUpdate(
      { r2Key },
      {
        $set: {
          userId: owner,
          conversionId: toOwnerObjectId(conversionId),
          role,
          sizeBytes: Math.max(0, Number(sizeBytes) || 0),
          mimeType,
          checksumSha256,
          status,
          deletedAt: null,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    logger.warn('File metadata write failed', { role, error: error.message });
    return null;
  }
}

export async function markFileDeleted(r2Key) {
  if (!isFileDbReady() || !r2Key) return null;
  try {
    return await FileRecord.findOneAndUpdate(
      { r2Key },
      { $set: { status: 'deleted', deletedAt: new Date() } },
      { new: true }
    );
  } catch (error) {
    logger.warn('File metadata delete flag failed', { error: error.message });
    return null;
  }
}

/**
 * Storage usage for one owner, shaped like `fileVault.statsForOwner`.
 * Returns `null` when the database is unavailable.
 */
export async function storageStatsForUser(userId) {
  if (!isFileDbReady()) return null;
  const owner = toOwnerObjectId(userId);
  if (!owner) return null;

  try {
    const rows = await FileRecord.aggregate([
      { $match: { userId: owner, status: { $ne: 'deleted' } } },
      { $group: { _id: '$role', count: { $sum: 1 }, bytes: { $sum: '$sizeBytes' } } },
    ]);

    const byRole = new Map(rows.map((row) => [row._id, row]));
    const original = byRole.get('original') || { count: 0, bytes: 0 };
    const output = byRole.get('output') || { count: 0, bytes: 0 };

    return {
      originalCount: original.count,
      outputCount: output.count,
      objectCount: original.count + output.count,
      originalBytes: original.bytes,
      outputBytes: output.bytes,
      usedBytes: original.bytes + output.bytes,
      quotaBytes: DEFAULT_QUOTA_BYTES,
    };
  } catch (error) {
    logger.warn('Storage usage aggregation failed', { error: error.message });
    return null;
  }
}

export async function deleteFilesForUser(userId) {
  if (!isFileDbReady()) return 0;
  const owner = toOwnerObjectId(userId);
  if (!owner) return 0;
  const result = await FileRecord.deleteMany({ userId: owner });
  return result.deletedCount || 0;
}
