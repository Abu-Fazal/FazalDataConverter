import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { r2Storage } from '../../../backend/src/modules/storage/cloudflare-r2.service.js';
import {
  deleteStoredKeyControlled,
  retryPendingDeletions,
  startDeletionRetryWorker,
  stopDeletionRetryWorker,
} from '../../../backend/src/modules/storage/deletion.service.js';
import {
  DELETE_RETRY_BASE_MS,
  DELETE_RETRY_MAX_MS,
  nextDeleteRetryAt,
} from '../../../backend/src/modules/storage/storage.constants.js';

const tempFiles = [];
const originalDelete = r2Storage.deleteFile;

function uniqueKey(name) {
  return `outputs/deletion-test/${crypto.randomUUID()}/${name}`;
}

afterEach(async () => {
  stopDeletionRetryWorker();
  r2Storage.deleteFile = originalDelete;
  while (tempFiles.length) {
    await fs.rm(tempFiles.pop(), { force: true });
  }
});

describe('controlled deletion policy', () => {
  it('backs off exponentially and caps the retry delay', () => {
    const from = new Date('2026-12-02T00:00:00.000Z');
    const delay = (attempts) => nextDeleteRetryAt(attempts, from).getTime() - from.getTime();

    expect(delay(1)).toBe(DELETE_RETRY_BASE_MS);
    expect(delay(2)).toBe(DELETE_RETRY_BASE_MS * 2);
    expect(delay(3)).toBe(DELETE_RETRY_BASE_MS * 4);
    expect(delay(99)).toBe(DELETE_RETRY_MAX_MS);
    expect(delay(0)).toBe(DELETE_RETRY_BASE_MS);
  });
});

describe('deleteStoredKeyControlled', () => {
  it('confirms deletion of a stored object', async () => {
    const key = uniqueKey('gone.json');
    await r2Storage.uploadFile(key, Buffer.from('{}'), 'application/json');

    const result = await deleteStoredKeyControlled(key);

    expect(result).toEqual({ status: 'deleted' });
    expect(await r2Storage.headObject(key)).toBeNull();
  });

  it('treats an already-missing local file as deleted', async () => {
    const missing = path.join(os.tmpdir(), `deletion-missing-${crypto.randomUUID()}.tmp`);

    const result = await deleteStoredKeyControlled(missing);

    expect(result).toEqual({ status: 'deleted' });
  });

  it('reports pending and keeps metadata when the bytes cannot be removed', async () => {
    r2Storage.deleteFile = vi.fn(async () => {
      throw new Error('r2 unavailable');
    });

    const result = await deleteStoredKeyControlled(uniqueKey('stuck.json'));

    expect(result.status).toBe('pending');
    expect(result.error).toBe('r2 unavailable');
    expect(r2Storage.deleteFile).toHaveBeenCalledTimes(1);
  });

  it('skips empty keys without touching storage', async () => {
    const spy = vi.fn();
    r2Storage.deleteFile = spy;

    expect(await deleteStoredKeyControlled(null)).toEqual({ status: 'deleted', skipped: true });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('deletion retry sweep', () => {
  it('returns an empty summary when no database is available', async () => {
    const summary = await retryPendingDeletions();

    expect(summary).toEqual({ attempted: 0, deleted: 0, pending: 0 });
  });

  it('guards the retry worker against double start and stop', () => {
    expect(startDeletionRetryWorker({ intervalMs: 60_000 })).toBe(true);
    expect(startDeletionRetryWorker({ intervalMs: 60_000 })).toBe(false);
    expect(stopDeletionRetryWorker()).toBe(true);
    expect(stopDeletionRetryWorker()).toBe(false);
  });
});
