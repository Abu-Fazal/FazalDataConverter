import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterAll } from 'vitest';
import { r2Storage } from '../../../backend/src/modules/storage/cloudflare-r2.service.js';
import {
  deleteStoredObject,
  ensureLocalCopy,
  sendStoredObject,
  storedKeyExists,
} from '../../../backend/src/modules/storage/download.service.js';

const createdKeys = [];
const tempFiles = [];

function uniqueKey(name) {
  return `outputs/download-test/${crypto.randomUUID()}/${name}`;
}

function fakeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end(buffer) {
      this.body = buffer;
      return this;
    },
  };
}

afterAll(async () => {
  while (createdKeys.length) {
    try {
      await r2Storage.deleteFile(createdKeys.pop());
    } catch {
      // best-effort cleanup
    }
  }
  while (tempFiles.length) {
    await fs.rm(tempFiles.pop(), { force: true });
  }
});

describe('stored object download helpers (simulated mode)', () => {
  it('recognises object keys and local paths', () => {
    expect(storedKeyExists('outputs/u/j/a.json')).toBe(true);
    expect(storedKeyExists('originals/u/j/a.xlsx')).toBe(true);
    expect(storedKeyExists('C:\\temp\\a.json')).toBe(false);
    expect(storedKeyExists('memory:job-1')).toBe(false);
    expect(storedKeyExists(null)).toBe(false);
  });

  it('proxies an R2 object with download headers', async () => {
    const key = uniqueKey('data.json');
    const body = Buffer.from('{"ok":true}', 'utf8');
    await r2Storage.uploadFile(key, body, 'application/json');
    createdKeys.push(key);

    const res = fakeResponse();
    await sendStoredObject(res, key, 'data.json');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/json');
    expect(res.headers['content-disposition']).toBe('attachment; filename="data.json"');
    expect(Buffer.from(res.body).equals(body)).toBe(true);
  });

  it('returns 404 for a missing object', async () => {
    const res = fakeResponse();
    await sendStoredObject(res, uniqueKey('gone.json'), 'gone.json');
    expect(res.statusCode).toBe(404);
    expect(res.body.error).toBe('FILE_NOT_FOUND');
  });

  it('deletes R2 objects and restores copies into a local path', async () => {
    const key = uniqueKey('copy.txt');
    const body = Buffer.from('copy me', 'utf8');
    await r2Storage.uploadFile(key, body, 'text/plain');
    createdKeys.push(key);

    const dest = path.join(os.tmpdir(), `download-copy-${crypto.randomUUID()}.txt`);
    tempFiles.push(dest);
    expect(await ensureLocalCopy(key, dest)).toBe(true);
    expect((await fs.readFile(dest)).equals(body)).toBe(true);

    const deleted = await deleteStoredObject(key);
    expect(deleted.success).toBe(true);
    createdKeys.pop();
    expect(await r2Storage.headObject(key)).toBeNull();
  });
});
