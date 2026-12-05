import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { ROOT } from '../../helpers/paths.js';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';
import {
  runConversionJob,
  executeWithTimeout,
  resolveExecutionTimeoutMs,
} from '../../../backend/src/modules/converter/conversion.worker.js';
import {
  parseIdempotencyKey,
  idempotencyScope,
  rememberIdempotentJob,
  recallIdempotentJob,
  clearIdempotencyCache,
} from '../../../backend/src/modules/converter/idempotency.service.js';
import { config } from '../../../backend/src/core/config/backend.config.js';

beforeEach(() => {
  jobManager.jobs.clear();
  clearIdempotencyCache();
});

function createJob(overrides = {}) {
  return jobManager.createJob(`job_${Math.random().toString(16).slice(2, 10)}`, {
    userId: null,
    originalFileName: 'sample.xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: 1024,
    request: { direction: 'excel-json', mode: 'normal' },
    ...overrides,
  });
}

describe('execution timeout', () => {
  it('runs within the configured limit locally', () => {
    expect(resolveExecutionTimeoutMs({ isServerless: false, configuredSeconds: 120 })).toBe(120_000);
  });

  it('reserves headroom under the 60 s serverless function cap', () => {
    const timeoutMs = resolveExecutionTimeoutMs({ isServerless: true, configuredSeconds: 120 });
    expect(timeoutMs).toBe(55_000);
    expect(timeoutMs).toBeLessThan(60_000);
  });

  it('keeps vercel.json maxDuration at or above the job timeout', () => {
    const vercel = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf-8'),
    );
    expect(vercel.functions['api/*.js'].maxDuration).toBeGreaterThanOrEqual(config.jobTimeoutSeconds);
  });

  it('fails the job with ERR_JOB_TIMEOUT when execution overruns', async () => {
    const job = createJob();

    await executeWithTimeout(job.id, () => new Promise(() => {}), 20);

    expect(job.status).toBe('failed');
    expect(job.stage).toBe('Failed');
    expect(job.error).toMatch(/time limit/i);
    expect(job.result.diagnostics[0]).toMatchObject({
      code: 'ERR_JOB_TIMEOUT',
      severity: 'fatal',
    });
    expect(typeof job.finishedAt).toBe('string');
  });

  it('leaves the job untouched when execution finishes in time', async () => {
    const job = createJob();

    await executeWithTimeout(job.id, async () => {}, 500);

    expect(job.status).toBe('pending');
    expect(job.error).toBeNull();
    expect(job.finishedAt).toBeNull();
  });
});

describe('idempotent execution', () => {
  it('never re-runs a completed job', async () => {
    const job = createJob();
    jobManager.completeJob(job.id, { filename: 'sample.json', sizeBytes: 10 });
    const before = job.updatedAt;

    await runConversionJob(job.id);

    expect(job.status).toBe('completed');
    expect(job.result.filename).toBe('sample.json');
    expect(job.updatedAt).toBe(before);
  });

  it('never re-runs a cancelled job', async () => {
    const job = createJob();
    await jobManager.cancelJob(job.id);

    await runConversionJob(job.id);

    expect(job.status).toBe('cancelled');
  });
});

describe('idempotency keys', () => {
  it('accepts URL-safe keys and rejects short or invalid ones', () => {
    expect(parseIdempotencyKey({ get: () => 'order_1234567890' })).toEqual({
      key: 'order_1234567890',
      valid: true,
    });
    expect(parseIdempotencyKey({ get: () => 'short' })).toMatchObject({ valid: false });
    expect(parseIdempotencyKey({ get: () => 'bad key with spaces' }).valid).toBe(false);
    expect(parseIdempotencyKey({ get: () => null })).toEqual({ key: null, valid: true });
  });

  it('scopes guests by session and users by account', () => {
    expect(idempotencyScope({ userId: '507f1f77bcf86cd799439011', sessionID: 's1' })).toBe(
      'user:507f1f77bcf86cd799439011',
    );
    expect(idempotencyScope({ userId: null, sessionID: 'abc' })).toBe('session:abc');
  });

  it('replays a remembered job within the TTL and forgets it after expiry', () => {
    rememberIdempotentJob('session:a', 'key_12345678', 'job_1', { now: 1000 });

    expect(recallIdempotentJob('session:a', 'key_12345678', { now: 1000 + 60_000 })).toBe('job_1');
    expect(recallIdempotentJob('session:a', 'key_12345678', { now: 1000 + 16 * 60_000 })).toBeNull();
  });

  it('never leaks a key across owners', () => {
    rememberIdempotentJob('session:a', 'key_12345678', 'job_1');

    expect(recallIdempotentJob('session:a', 'key_12345678')).toBe('job_1');
    expect(recallIdempotentJob('session:b', 'key_12345678')).toBeNull();
  });
});
