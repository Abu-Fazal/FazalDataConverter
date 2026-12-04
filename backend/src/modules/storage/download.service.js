import fs from 'fs';
import path from 'path';
import { r2Storage } from './cloudflare-r2.service.js';
import { isObjectKey } from './r2-keys.js';
import { purgeTempFile } from './cleanup.service.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Shared helpers for serving and deleting stored conversion files, whether the
 * bytes live in Cloudflare R2 (object key) or a local temp path (simulated mode).
 */

/** Object keys are assumed present in R2 until a deletedAt flag says otherwise. */
export function storedKeyExists(key) {
  if (!key) return false;
  if (isObjectKey(key)) return true;
  if (String(key).startsWith('memory:')) return false;
  try {
    return fs.existsSync(key);
  } catch {
    return false;
  }
}

const MIME_BY_EXTENSION = {
  '.json': 'application/json',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12',
  '.xls': 'application/vnd.ms-excel',
  '.bson': 'application/bson',
  '.js': 'text/javascript',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
};

function mimeForName(name) {
  return MIME_BY_EXTENSION[path.extname(String(name || '')).toLowerCase()] || null;
}

/** Sends a stored object (proxied from R2, or streamed for local paths). */
export async function sendStoredObject(res, key, downloadName, contentType = null) {
  const name = path.basename(String(downloadName || key || 'download'));

  if (isObjectKey(key)) {
    // Proxying keeps Content-Disposition/content-type on the API origin, so the
    // SPA's credentialed fetch (and CORS) behaves exactly as with local files.
    try {
      const buffer = await r2Storage.downloadFile(key);
      if (!buffer) {
        return res.status(404).json({
          error: 'FILE_NOT_FOUND',
          message: 'The requested file could not be found.',
        });
      }
      res.setHeader('Content-Type', contentType || mimeForName(name) || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.setHeader('Content-Length', String(buffer.length));
      return res.end(buffer);
    } catch (error) {
      logger.error('Stored object download failed', { key, error: error.message });
      if (!res.headersSent) {
        res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the stored file.' });
      }
      return true;
    }
  }

  if (!storedKeyExists(key)) {
    if (!res.headersSent) {
      res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'The requested file could not be found.' });
    }
    return true;
  }

  return new Promise((resolve) => {
    res.download(key, name, (error) => {
      if (error && !res.headersSent) {
        res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the stored file.' });
      }
      resolve(true);
    });
  });
}

/**
 * Deletes a stored object, R2 first. Throws when the remote delete fails so
 * callers can keep the metadata and retry (P2.3), instead of orphaning bytes.
 */
export async function deleteStoredObject(key) {
  if (!key) return { success: true, skipped: true };
  if (isObjectKey(key)) {
    return r2Storage.deleteFile(key);
  }
  await purgeTempFile(key);
  return { success: true, key };
}

/** Restores an R2 object into a local temp path (used when a temp copy expired). */
export async function ensureLocalCopy(key, destPath) {
  if (!isObjectKey(key)) return false;
  const written = await r2Storage.downloadFileToPath(key, destPath);
  return Boolean(written);
}
