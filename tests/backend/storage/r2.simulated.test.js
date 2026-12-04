import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { r2Storage } from '../../../backend/src/modules/storage/cloudflare-r2.service.js';

const uploaded = [];

function uniqueKey(suffix) {
  return `conversions/r2-test-${crypto.randomUUID()}.${suffix}`;
}

afterEach(async () => {
  while (uploaded.length) {
    const key = uploaded.pop();
    try {
      await r2Storage.deleteFile(key);
    } catch {
      // best-effort cleanup of files this suite created
    }
  }
});

describe('R2 service (simulated mode)', () => {
  beforeAll(() => {
    // tests/vitest.config.js pins the R2 keys to '' so the bucket is never touched
    expect(r2Storage.isConfigured).toBe(false);
  });

  it('reports simulated presigned URLs', async () => {
    const key = uniqueKey('txt');
    const download = await r2Storage.getPresignedDownloadUrl(key, 120);
    const upload = await r2Storage.getPresignedUploadUrl(key, 120, 'text/plain');
    expect(download.startsWith('/api/files/download/')).toBe(true);
    expect(upload.startsWith('/api/files/upload/')).toBe(true);
  });

  it('round-trips upload → head → download → delete', async () => {
    const key = uniqueKey('txt');
    const body = Buffer.from(`hello r2 ${crypto.randomUUID()}`, 'utf8');

    const result = await r2Storage.uploadFile(key, body, 'text/plain');
    uploaded.push(key);
    expect(result.isSimulated).toBe(true);
    expect(result.key).toBe(key);
    expect(result.sizeBytes).toBe(body.length);
    expect(result.url).toBe(`/api/files/download/${path.basename(key)}`);

    const head = await r2Storage.headObject(key);
    expect(head).not.toBeNull();
    expect(head.isSimulated).toBe(true);
    expect(head.sizeBytes).toBe(body.length);

    const downloaded = await r2Storage.downloadFile(key);
    expect(downloaded).not.toBeNull();
    expect(downloaded.equals(body)).toBe(true);

    const deleted = await r2Storage.deleteFile(key);
    expect(deleted).toEqual({ success: true, key });
    uploaded.pop();

    expect(await r2Storage.headObject(key)).toBeNull();
    expect(await r2Storage.downloadFile(key)).toBeNull();
  });

  it('accepts a file path as the upload source and downloads to a path', async () => {
    const sourcePath = path.join(os.tmpdir(), `r2-source-${crypto.randomUUID()}.bin`);
    const destPath = path.join(os.tmpdir(), `r2-dest-${crypto.randomUUID()}.bin`);
    const body = Buffer.from([1, 2, 3, 4, 5, 250, 251, 252]);
    await fs.writeFile(sourcePath, body);

    const key = uniqueKey('bin');
    try {
      const result = await r2Storage.uploadFile(key, sourcePath, 'application/octet-stream');
      uploaded.push(key);
      expect(result.sizeBytes).toBe(body.length);

      const written = await r2Storage.downloadFileToPath(key, destPath);
      expect(written).toBe(destPath);
      expect((await fs.readFile(destPath)).equals(body)).toBe(true);
    } finally {
      await fs.rm(sourcePath, { force: true });
      await fs.rm(destPath, { force: true });
    }
  });
});
