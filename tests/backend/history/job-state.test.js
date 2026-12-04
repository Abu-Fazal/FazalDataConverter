import { describe, it, expect, beforeEach } from 'vitest';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';
import {
  jobToRecord,
  recordToHistoryEntry,
} from '../../../backend/src/modules/history/conversion.repository.js';
import {
  reconcileStaleJobs,
  defaultStaleMs,
} from '../../../backend/src/modules/history/job-recovery.service.js';

beforeEach(() => {
  jobManager.jobs.clear();
});

function createJob(overrides = {}) {
  return jobManager.createJob(`job_${Math.random().toString(16).slice(2, 10)}`, {
    userId: '507f1f77bcf86cd799439011',
    originalFileName: 'sales.xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: 2048,
    request: { direction: 'excel-json', mode: 'normal' },
    ...overrides,
  });
}

describe('job state machine transitions', () => {
  it('starts pending with a heartbeat but no run timestamps', () => {
    const job = createJob();

    expect(job).toMatchObject({
      status: 'pending',
      progress: 0,
      startedAt: null,
      finishedAt: null,
    });
    expect(typeof job.lastHeartbeatAt).toBe('string');
  });

  it('records startedAt and heartbeats on the first progress update', () => {
    const job = createJob();

    jobManager.updateProgress(job.id, 25, 'Reading workbook');

    expect(job.status).toBe('processing');
    expect(job.progress).toBe(25);
    expect(job.stage).toBe('Reading workbook');
    expect(typeof job.startedAt).toBe('string');
    expect(job.finishedAt).toBeNull();
    expect(typeof job.lastHeartbeatAt).toBe('string');
  });

  it('stamps finishedAt and the terminal stage on completion', () => {
    const job = createJob();
    jobManager.updateProgress(job.id, 10, 'Parsing');

    jobManager.completeJob(job.id, { filename: 'sales.json', sizeBytes: 5 });

    expect(job).toMatchObject({
      status: 'completed',
      progress: 100,
      stage: 'Completed',
      error: null,
    });
    expect(typeof job.finishedAt).toBe('string');
    expect(job.finishedAt).toBe(job.lastHeartbeatAt);
  });

  it('ignores fail and progress after completion', () => {
    const job = createJob();
    jobManager.completeJob(job.id, { filename: 'sales.json' });
    const finishedAt = job.finishedAt;

    jobManager.failJob(job.id, 'late error');
    expect(job.status).toBe('completed');
    expect(job.error).toBeNull();

    jobManager.updateProgress(job.id, 50, 'Regression');
    expect(job.progress).toBe(100);
    expect(job.stage).toBe('Completed');
    expect(job.finishedAt).toBe(finishedAt);
  });

  it('ignores completion after failure', () => {
    const job = createJob();
    jobManager.failJob(job.id, 'bad cell');

    expect(job.status).toBe('failed');
    expect(job.stage).toBe('Failed');
    expect(job.error).toBe('bad cell');
    expect(typeof job.finishedAt).toBe('string');

    jobManager.completeJob(job.id, { filename: 'sales.json' });
    expect(job.status).toBe('failed');
    expect(job.result).toBeNull();
  });

  it('refuses to cancel an already finished job', async () => {
    const completed = createJob();
    jobManager.completeJob(completed.id, { filename: 'sales.json' });

    await expect(jobManager.cancelJob(completed.id)).resolves.toBeNull();
    expect(completed.status).toBe('completed');
  });

  it('cancels an active job and moves it to a terminal state', async () => {
    const job = createJob();
    jobManager.updateProgress(job.id, 40, 'Writing Excel workbook');

    const cancelled = await jobManager.cancelJob(job.id);

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.stage).toBe('Cancelled by user');
    expect(typeof cancelled.finishedAt).toBe('string');
    await expect(jobManager.cancelJob(job.id)).resolves.toBeNull();
  });

  it('does not accept progress on a cancelled job', async () => {
    const job = createJob();
    await jobManager.cancelJob(job.id);

    jobManager.updateProgress(job.id, 80, 'Late progress');
    expect(job.status).toBe('cancelled');
    expect(job.progress).toBe(0);
  });
});

describe('durable state mapping', () => {
  it('persists progress, stage and timestamps into the stored record', () => {
    const job = createJob();
    jobManager.updateProgress(job.id, 45, 'Converting rows');
    jobManager.completeJob(job.id, {
      filename: 'sales.json',
      sizeBytes: 1024,
      durationMs: 20,
      verification: { verified: true, coveragePct: 100 },
      counts: { fatal: 0, recoverable: 0, warnings: 0 },
    });

    const record = jobToRecord(job);

    expect(record).toMatchObject({
      status: 'completed',
      progress: 100,
      stage: 'Completed',
    });
    expect(record.startedAt).toBeInstanceOf(Date);
    expect(record.finishedAt).toBeInstanceOf(Date);
    expect(record.lastHeartbeatAt).toBeInstanceOf(Date);
  });

  it('defaults missing persisted progress and stage when reading history', () => {
    const base = {
      jobId: 'job_legacy',
      originalFileName: 'legacy.xlsx',
      sourceFormat: 'xlsx',
      targetFormat: 'json',
      status: 'completed',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-01T10:00:05.000Z'),
    };

    expect(recordToHistoryEntry(base)).toMatchObject({
      progress: 100,
      stage: 'Completed',
    });
    expect(
      recordToHistoryEntry({ ...base, status: 'processing', progress: 37, stage: 'Parsing rows' }),
    ).toMatchObject({ progress: 37, stage: 'Parsing rows' });
  });
});

describe('stale job reconciliation', () => {
  it('uses a staleness window of at least ten minutes', () => {
    expect(defaultStaleMs()).toBeGreaterThanOrEqual(10 * 60 * 1000);
  });

  it('is a no-op when the database is not connected', async () => {
    await expect(reconcileStaleJobs()).resolves.toEqual({ reconciled: 0 });
  });
});
