import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, loginMockUser } from '../../helpers/api.js';
import { xlsxBuffer } from '../../helpers/fixtures.js';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';
import { runConversionJob } from '../../../backend/src/modules/converter/conversion.worker.js';
import { config } from '../../../backend/src/core/config/backend.config.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

beforeEach(() => {
  jobManager.jobs.clear();
});

async function writeTemp(name, contents) {
  const filePath = path.join(path.resolve(config.tempStoragePath), `${Date.now()}-${name}`);
  await fs.writeFile(filePath, contents);
  return filePath;
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function createJob(details = {}) {
  return jobManager.createJob(`job_${crypto.randomBytes(4).toString('hex')}`, {
    userId: null,
    originalFileName: 'cancel.xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: 16,
    request: { direction: 'excel-json', mode: 'normal' },
    ...details,
  });
}

describe('cancel state machine', () => {
  it('is a no-op after completion', async () => {
    const job = createJob();
    jobManager.completeJob(job.id, { filename: 'done.json', sizeBytes: 5 });

    await expect(jobManager.cancelJob(job.id)).resolves.toBeNull();
    expect(job.status).toBe('completed');
    expect(job.result.filename).toBe('done.json');
  });

  it('is a no-op after failure and after a first cancel', async () => {
    const failed = createJob();
    jobManager.failJob(failed.id, 'bad cell');
    await expect(jobManager.cancelJob(failed.id)).resolves.toBeNull();
    expect(failed.status).toBe('failed');

    const active = createJob();
    await expect(jobManager.cancelJob(active.id)).resolves.toMatchObject({ status: 'cancelled' });
    await expect(jobManager.cancelJob(active.id)).resolves.toBeNull();
  });

  it('purges the source temp file when cancelling an active job', async () => {
    const filePath = await writeTemp('source.xlsx', 'buffer');
    const job = createJob({ tempFilePath: filePath });
    jobManager.updateProgress(job.id, 25, 'Reading workbook');

    const cancelled = await jobManager.cancelJob(job.id);

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.result).toBeNull();
    expect(await exists(filePath)).toBe(false);
  });
});

describe('cancel racing an in-flight worker', () => {
  it('stops the worker, keeps the cancelled state, and leaves no output', async () => {
    const filePath = await writeTemp('race.xlsx', await xlsxBuffer());
    const job = createJob({ tempFilePath: filePath });

    const running = runConversionJob(job.id);
    await jobManager.cancelJob(job.id);
    await running;

    expect(job.status).toBe('cancelled');
    expect(job.result).toBeNull();
  });
});

describe('POST /jobs/cancel/:jobId', () => {
  it('never rewrites a completed job', async () => {
    const agent = request.agent(app);
    const user = await loginMockUser(agent);
    const job = createJob({ userId: user.id });
    jobManager.completeJob(job.id, { filename: 'done.json', sizeBytes: 5 });

    const response = await agent.post(`/api/jobs/cancel/${job.id}`);

    expect(response.status).toBe(409);
    expect(response.body.error).toBe('JOB_NOT_CANCELLABLE');
    expect(job.status).toBe('completed');
    expect(job.result.filename).toBe('done.json');
  });

  it('resolves concurrent cancels with one success and one 409', async () => {
    const agent = request.agent(app);
    const user = await loginMockUser(agent);
    const filePath = await writeTemp('double.xlsx', 'buffer');
    const job = createJob({ userId: user.id, tempFilePath: filePath });
    jobManager.updateProgress(job.id, 40, 'Converting rows');

    const [first, second] = await Promise.all([
      agent.post(`/api/jobs/cancel/${job.id}`),
      agent.post(`/api/jobs/cancel/${job.id}`),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(job.status).toBe('cancelled');
    expect(await exists(filePath)).toBe(false);
  });

  it('returns 404 for unknown jobs', async () => {
    const agent = request.agent(app);
    const response = await agent.post('/api/jobs/cancel/missing-job-id');

    expect(response.status).toBe(404);
  });
});
