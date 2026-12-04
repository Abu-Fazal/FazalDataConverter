import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { r2Storage } from '../../../backend/src/modules/storage/cloudflare-r2.service.js';
import {
  remoteStorageEnabled,
  persistSourceObject,
  persistOutputObject,
} from '../../../backend/src/modules/storage/output-storage.service.js';

const tempFiles = [];
const originalUpload = r2Storage.uploadFile;

async function tempFile(name, body) {
  const filePath = path.join(os.tmpdir(), `osc-${crypto.randomUUID()}-${name}`);
  await fs.writeFile(filePath, body);
  tempFiles.push(filePath);
  return filePath;
}

afterEach(async () => {
  r2Storage.isConfigured = false;
  r2Storage.uploadFile = originalUpload;
  while (tempFiles.length) {
    await fs.rm(tempFiles.pop(), { force: true });
  }
});

describe('output storage service', () => {
  it('stays disabled in simulated mode and never touches the bucket', async () => {
    const spy = vi.fn();
    r2Storage.uploadFile = spy;
    const filePath = await tempFile('source.xlsx', 'data');

    expect(remoteStorageEnabled()).toBe(false);
    expect(
      await persistSourceObject({ ownerId: 'owner1', jobId: 'job1', filePath, fileName: 'source.xlsx' }),
    ).toBeNull();
    expect(
      await persistOutputObject({ ownerId: null, jobId: 'job1', payload: '{}', fileName: 'out.json' }),
    ).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('uploads a source file under its namespaced original key', async () => {
    r2Storage.isConfigured = true;
    const calls = [];
    r2Storage.uploadFile = vi.fn(async (...args) => {
      calls.push(args);
      return { sizeBytes: 3, url: 'https://cdn.example/original' };
    });

    const filePath = await tempFile('book.xlsx', 'abc');
    const result = await persistSourceObject({
      ownerId: 'owner1',
      jobId: 'job1',
      filePath,
      fileName: 'my book.xlsx',
      mimeType: 'application/x-test',
    });

    expect(result).toEqual({
      r2Key: 'originals/owner1/job1/my book.xlsx',
      sizeBytes: 3,
      url: 'https://cdn.example/original',
    });
    expect(calls[0][0]).toBe('originals/owner1/job1/my book.xlsx');
    expect(calls[0][1]).toBe(filePath);
    expect(calls[0][2]).toBe('application/x-test');
    expect(calls[0][3]).toMatchObject({ jobId: 'job1', role: 'original' });
  });

  it('uploads an in-memory payload under the guest output key', async () => {
    r2Storage.isConfigured = true;
    r2Storage.uploadFile = vi.fn(async () => ({ sizeBytes: 2, url: 'u' }));

    const result = await persistOutputObject({
      ownerId: null,
      jobId: 'job2',
      payload: '{}',
      fileName: 'data.json',
      mimeType: 'application/json',
    });

    expect(result.r2Key).toBe('outputs/guest/job2/data.json');
    expect(result.sizeBytes).toBe(2);
  });

  it('falls back gracefully when the upload fails', async () => {
    r2Storage.isConfigured = true;
    r2Storage.uploadFile = vi.fn(async () => {
      throw new Error('network down');
    });

    const filePath = await tempFile('source.xlsx', 'abc');
    expect(
      await persistSourceObject({ ownerId: 'owner1', jobId: 'job1', filePath, fileName: 'source.xlsx' }),
    ).toBeNull();
    expect(
      await persistOutputObject({ ownerId: 'owner1', jobId: 'job1', payload: '{}', fileName: 'o.json' }),
    ).toBeNull();
  });
});
