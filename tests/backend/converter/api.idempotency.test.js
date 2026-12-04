import request from 'supertest';
import { loadApp, pollJob, upload, loginMockUser } from '../../helpers/api.js';
import { xlsxBuffer } from '../../helpers/fixtures.js';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

let keyCounter = 0;
function uniqueKey() {
  keyCounter += 1;
  return `idem_${Date.now()}_${keyCounter}`;
}

async function submitJob(agent, { key, name = 'idempotent.xlsx' } = {}) {
  const uploaded = await upload(agent, await xlsxBuffer(), name);
  expect(uploaded.status).toBe(200);

  const call = agent.post('/api/converter/jobs');
  if (key) call.set('Idempotency-Key', key);

  return call.send({
    tempId: uploaded.body.file.tempId,
    originalName: name,
    direction: 'excel-json',
    mode: 'normal',
    consentAccepted: true,
  });
}

describe('POST /jobs idempotency', () => {
  it('replays the original job instead of converting twice', async () => {
    const agent = request.agent(app);
    const key = uniqueKey();

    const first = await submitJob(agent, { key });
    expect(first.status).toBe(202);
    expect(first.body.idempotentReplay).toBeUndefined();

    const second = await submitJob(agent, { key });
    expect(second.status).toBe(202);
    expect(second.body.jobId).toBe(first.body.jobId);
    expect(second.body.idempotentReplay).toBe(true);

    const matching = jobManager
      .listAllJobs()
      .filter((job) => job.originalFileName === 'idempotent.xlsx');
    expect(matching).toHaveLength(1);

    const completed = await pollJob(agent, first.body.jobId);
    expect(completed.status).toBe('completed');
  });

  it('scopes keys per session so another guest gets its own job', async () => {
    const key = uniqueKey();
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    const first = await submitJob(agentA, { key });
    const second = await submitJob(agentB, { key });

    expect(second.body.jobId).not.toBe(first.body.jobId);
    expect(second.body.idempotentReplay).toBeUndefined();
  });

  it('rejects malformed keys before creating a job', async () => {
    const agent = request.agent(app);
    const response = await submitJob(agent, { key: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_IDEMPOTENCY_KEY');
  });
});

describe('retry deduplication', () => {
  it('returns the already queued retry for the same job', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const created = await submitJob(agent, { name: 'retry-source.xlsx' });
    const original = await pollJob(agent, created.body.jobId);
    expect(original.status).toBe('completed');

    const live = jobManager.getJob(created.body.jobId);
    const inFlight = jobManager.createJob('job_retry_inflight', {
      userId: live.userId,
      originalFileName: live.originalFileName,
      sourceFormat: live.sourceFormat,
      targetFormat: live.targetFormat,
      fileSizeBytes: live.fileSizeBytes,
      request: {
        direction: 'excel-json',
        mode: 'normal',
        retryOf: created.body.jobId,
      },
    });

    const retry = await agent
      .post(`/api/converter/jobs/${created.body.jobId}/retry`)
      .send({ overrides: [] });

    expect(retry.status).toBe(202);
    expect(retry.body.jobId).toBe(inFlight.id);
    expect(retry.body.idempotentReplay).toBe(true);

    jobManager.removeJob(inFlight.id);
  });
});
