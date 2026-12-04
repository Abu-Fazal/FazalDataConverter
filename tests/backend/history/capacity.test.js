import { describe, it, expect, beforeEach } from 'vitest';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';
import { fileVault, DEFAULT_QUOTA_BYTES } from '../../../backend/src/modules/storage/storage.service.js';
import {
  evaluateSaveCapacity,
  userUsage,
  capacityPayload,
  canTrackCapacity,
  CAPACITY_REASONS,
} from '../../../backend/src/modules/history/capacity.service.js';
import { MAX_SAVED_RECORDS } from '../../../backend/src/modules/history/history.constants.js';
import { persistJob } from '../../../backend/src/modules/history/history.service.js';

const ownerId = '0123456789abcdef01234567';
let counter = 0;

function seedJob(userId = ownerId, saved = true) {
  counter += 1;
  return jobManager.createJob(`capacity-job-${counter}`, {
    originalFileName: `capacity-${counter}.xlsx`,
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: 1000,
    tempFilePath: `memory:capacity-${counter}`,
    userId,
    saved,
  });
}

beforeEach(() => {
  jobManager.jobs.clear();
  fileVault.clear();
});

describe('capacity ownership', () => {
  it('only tracks registered accounts with real user ObjectIds', () => {
    expect(canTrackCapacity(ownerId)).toBe(true);
    expect(canTrackCapacity('mock_mongo_user_id')).toBe(false);
    expect(canTrackCapacity(null)).toBe(false);
  });
});

describe('saved record limit', () => {
  it('counts only saved jobs and allows saves below the limit', async () => {
    for (let index = 0; index < MAX_SAVED_RECORDS - 1; index += 1) seedJob();
    seedJob(ownerId, false); // refused job still sits in memory for live progress

    const usage = await userUsage(ownerId);
    expect(usage.historyCount).toBe(MAX_SAVED_RECORDS - 1);
    expect(usage.historyFull).toBe(false);

    const capacity = await evaluateSaveCapacity(ownerId, 1000);
    expect(capacity.saved).toBe(true);
    expect(capacity.reason).toBeNull();
    expect(capacity.message).toBeNull();
  });

  it('blocks the next save at the record cap and returns a clear message', async () => {
    for (let index = 0; index < MAX_SAVED_RECORDS; index += 1) seedJob();

    const capacity = await evaluateSaveCapacity(ownerId, 1);
    expect(capacity.saved).toBe(false);
    expect(capacity.reason).toBe(CAPACITY_REASONS.HISTORY_LIMIT);
    expect(capacity.message).toContain(`${MAX_SAVED_RECORDS}-record`);
    expect(capacity.message).toMatch(/delete an older history record/i);
  });

  it('never persists a job whose save was refused', async () => {
    const job = seedJob(ownerId, false);
    await expect(persistJob(job)).resolves.toBeNull();
  });
});

describe('storage quota', () => {
  it('blocks a save when the incoming bytes exceed the 1 GB quota', async () => {
    fileVault.register({
      filePath: 'memory:quota-original',
      ownerId,
      kind: 'original',
      sizeBytes: DEFAULT_QUOTA_BYTES,
    });

    const usage = await userUsage(ownerId);
    expect(usage.quotaBytes).toBe(DEFAULT_QUOTA_BYTES);
    expect(usage.usedBytes).toBe(DEFAULT_QUOTA_BYTES);
    expect(usage.storageFull).toBe(true);

    const capacity = await evaluateSaveCapacity(ownerId, 1);
    expect(capacity.saved).toBe(false);
    expect(capacity.reason).toBe(CAPACITY_REASONS.STORAGE_QUOTA);
    expect(capacity.message).toContain('1 GB');
  });

  it('allows a save that lands exactly on the quota boundary', async () => {
    fileVault.register({
      filePath: 'memory:quota-boundary',
      ownerId,
      kind: 'original',
      sizeBytes: DEFAULT_QUOTA_BYTES - 1000,
    });

    const fits = await evaluateSaveCapacity(ownerId, 1000);
    expect(fits.saved).toBe(true);

    const overflows = await evaluateSaveCapacity(ownerId, 1001);
    expect(overflows.saved).toBe(false);
    expect(overflows.reason).toBe(CAPACITY_REASONS.STORAGE_QUOTA);
  });

  it('reports a flat payload for API responses', async () => {
    seedJob();
    const payload = capacityPayload(await evaluateSaveCapacity(ownerId, 10));

    expect(payload).toMatchObject({
      saved: true,
      reason: null,
      message: null,
      historyCount: 1,
      historyLimit: MAX_SAVED_RECORDS,
      usedBytes: 0,
      quotaBytes: DEFAULT_QUOTA_BYTES,
    });
    expect(capacityPayload(null)).toBeNull();
  });
});
