import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { logger } from '../../core/logger/logger.service.js';
import { config } from '../../core/config/backend.config.js';

// Resolve from this module so the simulated bucket is cwd-independent
// (backend can boot from the repo root, backend/, or a workspace subdir).
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_BUCKET_DIR = path.resolve(MODULE_DIR, '../../../../backend/storage/processing');

/**
 * Cloudflare R2 Storage Service (TRD §9.8 & §9.12).
 * R2 is S3-compatible, so we drive it with the AWS SDK v3 client.
 *
 * The SDK is imported lazily and only when credentials are present, so that:
 *  - simulated/local mode (dev + tests) never requires the SDK to be installed
 *  - the real client is created at most once per process
 *  - a missing SDK surfaces as an actionable error only when R2 is actually used
 */
class R2StorageService {
  constructor() {
    const { accountId, accessKeyId, secretAccessKey, bucketName, publicDomain } = config.r2;
    this.accountId = accountId;
    this.accessKeyId = accessKeyId;
    this.secretAccessKey = secretAccessKey;
    this.bucketName = bucketName;
    this.publicDomain = publicDomain;
    this.endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : null;
    this.isConfigured = Boolean(accountId && accessKeyId && secretAccessKey);

    this._sdkPromise = null;
    this._client = null;

    if (!this.isConfigured) {
      logger.info('Cloudflare R2 credentials not fully set. Local simulated R2 storage active.');
    } else {
      logger.info('Cloudflare R2 S3 client configured.', { bucket: this.bucketName });
    }
  }

  /** Lazily load the AWS SDK v3 modules once. */
  async _loadSdk() {
    if (!this._sdkPromise) {
      this._sdkPromise = Promise.all([
        import('@aws-sdk/client-s3'),
        import('@aws-sdk/s3-request-presigner'),
      ]).then(([s3, presigner]) => ({ s3, presigner }));
    }
    return this._sdkPromise;
  }

  async _getClient() {
    if (this._client) return this._client;
    const { s3 } = await this._loadSdk();
    this._client = new s3.S3Client({
      region: 'auto',
      endpoint: this.endpoint,
      credentials: {
        accessKeyId: this.accessKeyId,
        secretAccessKey: this.secretAccessKey,
      },
    });
    return this._client;
  }

  _localPath(objectKey) {
    return path.join(LOCAL_BUCKET_DIR, path.basename(objectKey));
  }

  async _readSource(fileBufferOrPath) {
    if (typeof fileBufferOrPath === 'string') {
      return fs.readFile(fileBufferOrPath);
    }
    if (fileBufferOrPath instanceof Uint8Array) {
      return Buffer.from(fileBufferOrPath);
    }
    throw new TypeError('uploadFile source must be a Buffer/Uint8Array or a file path string.');
  }

  /**
   * Uploads a buffer/path to the bucket under the exact object key provided.
   * Returns { key, bucket, url, sizeBytes, isSimulated }.
   */
  async uploadFile(objectKey, fileBufferOrPath, contentType = 'application/octet-stream', metadata = {}) {
    const body = await this._readSource(fileBufferOrPath);

    if (!this.isConfigured) {
      await fs.mkdir(LOCAL_BUCKET_DIR, { recursive: true });
      const targetPath = this._localPath(objectKey);
      await fs.writeFile(targetPath, body);
      logger.info('File saved to simulated R2 storage', { objectKey, targetPath });
      return {
        key: objectKey,
        bucket: this.bucketName,
        url: `/api/files/download/${path.basename(objectKey)}`,
        sizeBytes: body.length,
        isSimulated: true,
      };
    }

    const { s3 } = await this._loadSdk();
    const client = await this._getClient();
    try {
      await client.send(
        new s3.PutObjectCommand({
          Bucket: this.bucketName,
          Key: objectKey,
          Body: body,
          ContentType: contentType,
          ContentLength: body.length,
          Metadata: sanitizeMetadata(metadata),
        }),
      );
    } catch (error) {
      logger.error('R2 upload failed', { objectKey, error: error.message });
      throw error;
    }

    logger.info('R2 upload complete', { objectKey, sizeBytes: body.length });
    return {
      key: objectKey,
      bucket: this.bucketName,
      url: `${this.publicDomain}/${objectKey}`,
      sizeBytes: body.length,
      isSimulated: false,
    };
  }

  /** Downloads an object into memory. Returns null when the object is missing. */
  async downloadFile(objectKey) {
    if (!this.isConfigured) {
      try {
        return await fs.readFile(this._localPath(objectKey));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    }

    const { s3 } = await this._loadSdk();
    const client = await this._getClient();
    try {
      const result = await client.send(
        new s3.GetObjectCommand({ Bucket: this.bucketName, Key: objectKey }),
      );
      const bytes = await result.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (error) {
      if (isNotFound(error)) return null;
      logger.error('R2 download failed', { objectKey, error: error.message });
      throw error;
    }
  }

  /** Downloads an object straight to a destination path. Returns destPath, or null when missing. */
  async downloadFileToPath(objectKey, destPath) {
    const buffer = await this.downloadFile(objectKey);
    if (buffer == null) return null;
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.writeFile(destPath, buffer);
    return destPath;
  }

  /** Returns object metadata, or null when the object does not exist. */
  async headObject(objectKey) {
    if (!this.isConfigured) {
      try {
        const stat = await fs.stat(this._localPath(objectKey));
        return {
          key: objectKey,
          sizeBytes: stat.size,
          lastModified: stat.mtime.toISOString(),
          isSimulated: true,
        };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    }

    const { s3 } = await this._loadSdk();
    const client = await this._getClient();
    try {
      const result = await client.send(
        new s3.HeadObjectCommand({ Bucket: this.bucketName, Key: objectKey }),
      );
      return {
        key: objectKey,
        sizeBytes: result.ContentLength ?? 0,
        contentType: result.ContentType ?? null,
        etag: result.ETag ?? null,
        lastModified: result.LastModified ? result.LastModified.toISOString() : null,
        isSimulated: false,
      };
    } catch (error) {
      if (isNotFound(error)) return null;
      logger.error('R2 head request failed', { objectKey, error: error.message });
      throw error;
    }
  }

  /** Deletes an object. Missing objects are treated as already deleted. */
  async deleteFile(objectKey) {
    if (!this.isConfigured) {
      try {
        await fs.unlink(this._localPath(objectKey));
        logger.info('Object removed from simulated R2 storage', { objectKey });
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      return { success: true, key: objectKey };
    }

    const { s3 } = await this._loadSdk();
    const client = await this._getClient();
    try {
      await client.send(
        new s3.DeleteObjectCommand({ Bucket: this.bucketName, Key: objectKey }),
      );
    } catch (error) {
      logger.error('R2 delete failed', { objectKey, error: error.message });
      throw error;
    }

    logger.info('R2 object deleted', { objectKey });
    return { success: true, key: objectKey };
  }

  /**
   * Liveness probe for the configured bucket (health checks, P9.1).
   * Resolves when R2 answers; throws when unreachable or unconfigured.
   */
  async checkConnection(timeoutMs = 3000) {
    if (!this.isConfigured) {
      throw new Error('Cloudflare R2 is not configured');
    }

    const { s3 } = await this._loadSdk();
    const client = await this._getClient();
    await client.send(
      new s3.HeadBucketCommand({ Bucket: this.bucketName }),
      { abortSignal: AbortSignal.timeout(timeoutMs) },
    );
    return { status: 'up' };
  }

  /** Presigned GET URL (TRD §9.8). */
  async getPresignedDownloadUrl(objectKey, expiresInSeconds = 3600) {
    if (!this.isConfigured) {
      return `/api/files/download/${path.basename(objectKey)}?expires=${Date.now() + expiresInSeconds * 1000}`;
    }

    const { s3, presigner } = await this._loadSdk();
    const client = await this._getClient();
    return presigner.getSignedUrl(
      client,
      new s3.GetObjectCommand({ Bucket: this.bucketName, Key: objectKey }),
      { expiresIn: expiresInSeconds },
    );
  }

  /** Presigned PUT URL for direct-to-R2 uploads. */
  async getPresignedUploadUrl(objectKey, expiresInSeconds = 900, contentType = 'application/octet-stream') {
    if (!this.isConfigured) {
      return `/api/files/upload/${path.basename(objectKey)}?expires=${Date.now() + expiresInSeconds * 1000}`;
    }

    const { s3, presigner } = await this._loadSdk();
    const client = await this._getClient();
    return presigner.getSignedUrl(
      client,
      new s3.PutObjectCommand({
        Bucket: this.bucketName,
        Key: objectKey,
        ContentType: contentType,
      }),
      { expiresIn: expiresInSeconds },
    );
  }
}

function isNotFound(error) {
  return (
    error?.name === 'NotFound' ||
    error?.name === 'NoSuchKey' ||
    error?.$metadata?.httpStatusCode === 404
  );
}

// R2/S3 metadata values must be strings; drop nullish entries.
function sanitizeMetadata(metadata = {}) {
  const clean = {};
  for (const [key, value] of Object.entries(metadata || {})) {
    if (value == null) continue;
    clean[key] = String(value);
  }
  return clean;
}

export const r2Storage = new R2StorageService();
