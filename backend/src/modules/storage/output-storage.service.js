import fs from 'fs/promises';
import { r2Storage } from './cloudflare-r2.service.js';
import { originalKey, outputKey, safeObjectName } from './r2-keys.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Moves conversion inputs/outputs into Cloudflare R2 (TRD §9.8).
 *
 * Only active when real R2 credentials are configured. In simulated/dev/test
 * mode these helpers return null and the pipeline keeps using local temp paths,
 * so offline development and the test suite never need a bucket.
 */

export function remoteStorageEnabled() {
  return r2Storage.isConfigured;
}

async function uploadToBucket(key, source, contentType, metadata) {
  try {
    const result = await r2Storage.uploadFile(key, source, contentType, metadata);
    return { r2Key: key, sizeBytes: result.sizeBytes, url: result.url };
  } catch (error) {
    // Graceful degradation: the local temp copy stays usable, and the caller
    // records the local path instead. P2.3 retry logic owns hard failures.
    logger.warn('R2 upload failed; keeping local copy', {
      objectKey: key,
      error: error.message,
    });
    return null;
  }
}

/** Uploads a saved job's source file under its namespaced original key. */
export async function persistSourceObject({
  ownerId,
  jobId,
  filePath,
  fileName,
  mimeType = 'application/octet-stream',
}) {
  if (!remoteStorageEnabled() || !filePath) return null;
  try {
    await fs.access(filePath);
  } catch {
    return null;
  }

  const key = originalKey({ ownerId, jobId, fileName });
  return uploadToBucket(key, filePath, mimeType, { jobId, role: 'original' });
}

/** Uploads a saved job's output file or in-memory payload under its output key. */
export async function persistOutputObject({
  ownerId,
  jobId,
  filePath = null,
  payload = null,
  fileName,
  mimeType = 'application/octet-stream',
}) {
  if (!remoteStorageEnabled()) return null;

  let source = null;
  if (filePath) {
    try {
      await fs.access(filePath);
      source = filePath;
    } catch {
      source = null;
    }
  }
  if (!source && typeof payload === 'string') {
    source = Buffer.from(payload, 'utf-8');
  }
  if (!source) return null;

  const key = outputKey({
    ownerId,
    jobId,
    fileName: fileName || safeObjectName(`${jobId}.output`),
  });
  return uploadToBucket(key, source, mimeType, { jobId, role: 'output' });
}
