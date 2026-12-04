import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { sweepTempStorage } from '../../../backend/src/modules/storage/cleanup.service.js';
import {
  collectProtectedTempPaths,
  recoverTempStorage,
  runTempCleanup,
  startTempCleanupWorker,
  stopTempCleanupWorker,
} from '../../../backend/src/modules/storage/temp-cleanup.service.js';
import { TEMP_FILE_MAX_AGE_MS } from '../../../backend/src/modules/storage/storage.constants.js';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';

const HOUR = 60 * 60 * 1000;
const createdJobs = [];
let testDir = null;

async function makeDir() {
  testDir = path.join(os.tmpdir(), `fdc-temp-cleanup-${crypto.randomUUID()}`);
  await fs.mkdir(testDir, { recursive: true });
  return testDir;
}

async function makeFile(dir, name, ageMs = 0) {
  const filePath = path.join(dir, name);
  await fs.writeFile(filePath, 'data');
  if (ageMs > 0) {
    const stamp = new Date(Date.now() - ageMs);
    await fs.utimes(filePath, stamp, stamp);
  }
  return filePath;
}

function createJob(details = {}) {
  const jobId = `cleanup-${crypto.randomUUID()}`;
  const job = jobManager.createJob(jobId, details);
  createdJobs.push(jobId);
  return job;
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

afterEach(async () => {
  stopTempCleanupWorker();
  while (createdJobs.length) {
    jobManager.removeJob(createdJobs.pop());
  }
  if (testDir) {
    await fs.rm(testDir, { recursive: true, force: true });
    testDir = null;
  }
});

describe('temporary storage sweep', () => {
  it('removes only expired files that are not protected', async () => {
    const dir = await makeDir();
    const oldOrphan = await makeFile(dir, 'old-orphan.tmp', 2 * HOUR);
    const freshOrphan = await makeFile(dir, 'fresh-orphan.tmp');
    const oldActive = await makeFile(dir, 'old-active.tmp', 2 * HOUR);

    const summary = await sweepTempStorage({
      directory: dir,
      maxAgeMs: HOUR,
      protectedPaths: new Set([oldActive]),
    });

    expect(summary).toEqual({
      scanned: 3,
      removed: 1,
      keptActive: 1,
      keptRecent: 1,
      errors: 0,
    });
    expect(await exists(oldOrphan)).toBe(false);
    expect(await exists(freshOrphan)).toBe(true);
    expect(await exists(oldActive)).toBe(true);
  });

  it('treats a missing directory as an empty sweep', async () => {
    const summary = await sweepTempStorage({
      directory: path.join(os.tmpdir(), `fdc-missing-${crypto.randomUUID()}`),
      maxAgeMs: HOUR,
    });

    expect(summary).toEqual({ scanned: 0, removed: 0, keptActive: 0, keptRecent: 0, errors: 0 });
  });
});

describe('protected temp paths', () => {
  it('keeps active jobs and local-canonical files, drops redundant R2 copies', () => {
    const active = createJob({ tempFilePath: 'C:/temp/active-source.xlsx' });
    active.result = { outputPath: 'C:/temp/active-output.json' };

    const running = createJob({ tempFilePath: 'C:/temp/running-source.xlsx', r2OriginalKey: 'originals/u/j/a.xlsx' });

    const backedUp = createJob({ tempFilePath: 'C:/temp/backed-source.xlsx', r2OriginalKey: 'originals/u/j/b.xlsx' });
    jobManager.completeJob(backedUp.id, { outputPath: 'C:/temp/backed-output.json' });
    jobManager.setOutputObjectKey(backedUp.id, 'outputs/u/j/b.json');

    const localOnly = createJob({ tempFilePath: 'C:/temp/local-source.xlsx' });
    jobManager.completeJob(localOnly.id, { outputPath: 'C:/temp/local-output.json' });

    const deleted = createJob({ tempFilePath: 'C:/temp/deleted-source.xlsx' });
    jobManager.completeJob(deleted.id, { outputPath: 'C:/temp/deleted-output.json' });
    jobManager.markSourceDeleted('C:/temp/deleted-source.xlsx');
    jobManager.markOutputDeleted(deleted.id);

    const protectedPaths = collectProtectedTempPaths();

    expect(protectedPaths.has('C:/temp/active-source.xlsx')).toBe(true);
    expect(protectedPaths.has('C:/temp/active-output.json')).toBe(true);
    expect(protectedPaths.has('C:/temp/running-source.xlsx')).toBe(true);
    expect(protectedPaths.has('C:/temp/backed-source.xlsx')).toBe(false);
    expect(protectedPaths.has('C:/temp/backed-output.json')).toBe(false);
    expect(protectedPaths.has('C:/temp/local-source.xlsx')).toBe(true);
    expect(protectedPaths.has('C:/temp/local-output.json')).toBe(true);
    expect(protectedPaths.has('C:/temp/deleted-source.xlsx')).toBe(false);
    expect(protectedPaths.has('C:/temp/deleted-output.json')).toBe(false);
  });
});

describe('scheduled and startup cleanup', () => {
  it('removes expired orphans but never the source of an active job', async () => {
    const dir = await makeDir();
    const activeSource = await makeFile(dir, 'active-source.xlsx', 3 * HOUR);
    const orphan = await makeFile(dir, 'orphan.json', 3 * HOUR);
    createJob({ tempFilePath: activeSource });

    const summary = await runTempCleanup({ directory: dir, maxAgeMs: TEMP_FILE_MAX_AGE_MS });

    expect(summary.removed).toBe(1);
    expect(await exists(activeSource)).toBe(true);
    expect(await exists(orphan)).toBe(false);
  });

  it('recovers leftovers from a restart while sparing fresh uploads', async () => {
    const dir = await makeDir();
    const leftover = await makeFile(dir, 'leftover.xlsx', 30 * 60 * 1000);
    const freshUpload = await makeFile(dir, 'fresh.xlsx', 60 * 1000);

    const summary = await recoverTempStorage({ directory: dir });

    expect(summary).toMatchObject({ removed: 1, incompleteJobs: 0 });
    expect(await exists(leftover)).toBe(false);
    expect(await exists(freshUpload)).toBe(true);
  });

  it('guards the cleanup worker against double start and stop', () => {
    expect(startTempCleanupWorker({ intervalMs: 60_000 })).toBe(true);
    expect(startTempCleanupWorker({ intervalMs: 60_000 })).toBe(false);
    expect(stopTempCleanupWorker()).toBe(true);
    expect(stopTempCleanupWorker()).toBe(false);
  });
});
