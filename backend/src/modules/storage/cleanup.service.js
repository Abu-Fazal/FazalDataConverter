import fs from 'fs/promises';
import path from 'node:path';
import { logger } from '../../core/logger/logger.service.js';
import { config } from '../../core/config/backend.config.js';

/**
 * Safely removes a file from local temporary processing storage.
 */
export async function purgeTempFile(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
    logger.info('Temporary processing file purged successfully', { filePath });
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.warn('Failed to purge temporary file', { filePath, error: error.message });
    }
  }
}

/**
 * One sweep of the flat temporary storage directory (TRD §9.9).
 * Deletes files older than `maxAgeMs` unless their path is in `protectedPaths`.
 * Missing directories are not an error (fresh checkout / serverless boot).
 */
export async function sweepTempStorage({
  directory = path.resolve(config.tempStoragePath),
  maxAgeMs,
  protectedPaths = new Set(),
  now = Date.now(),
} = {}) {
  const summary = { scanned: 0, removed: 0, keptActive: 0, keptRecent: 0, errors: 0 };

  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.warn('Temporary storage sweep could not read the directory', {
        directory,
        error: error.message,
      });
    }
    return summary;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const filePath = path.join(directory, entry.name);
    summary.scanned += 1;

    if (protectedPaths.has(filePath)) {
      summary.keptActive += 1;
      continue;
    }

    try {
      const stat = await fs.stat(filePath);
      if (now - stat.mtimeMs <= maxAgeMs) {
        summary.keptRecent += 1;
        continue;
      }
      await fs.unlink(filePath);
      summary.removed += 1;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      summary.errors += 1;
      logger.warn('Temporary file cleanup failed', { filePath, error: error.message });
    }
  }

  if (summary.removed > 0 || summary.errors > 0) {
    logger.info('Temporary storage sweep finished', summary);
  }
  return summary;
}
