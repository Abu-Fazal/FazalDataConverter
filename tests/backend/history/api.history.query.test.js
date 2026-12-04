import request from 'supertest';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { loadApp, loginMockUser } from '../../helpers/api.js';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

beforeEach(() => {
  jobManager.jobs.clear();
});

function seedJob(userId, id, overrides = {}) {
  jobManager.createJob(id, {
    userId,
    originalFileName: overrides.fileName || `${id}.xlsx`,
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: overrides.fileSizeBytes || 128,
    request: { direction: overrides.direction || 'excel-json', mode: 'normal' },
  });

  const job = jobManager.getJob(id);
  if (overrides.createdAt) job.createdAt = overrides.createdAt;

  if (overrides.status === 'failed') {
    jobManager.failJob(id, 'validation failed', {
      counts: { fatal: 1, recoverable: 0, warnings: 0 },
      diagnostics: [{ severity: 'fatal', code: 'ERR_TEST' }],
      durationMs: 5,
    });
  } else if (overrides.status !== 'pending') {
    jobManager.completeJob(id, {
      filename: `${id}.json`,
      sizeBytes: 64,
      durationMs: 12,
      counts: { fatal: 0, recoverable: 0, warnings: 0 },
      verification: { verified: true, coveragePct: 100 },
      diagnostics: [],
    });
  }

  return job;
}

async function signedInAgent() {
  const agent = request.agent(app);
  const user = await loginMockUser(agent);
  return { agent, user };
}

describe('GET /api/jobs history queries', () => {
  it('filters, sorts and paginates the user’s own history', async () => {
    const { agent, user } = await signedInAgent();
    seedJob(user.id, 'job_alpha', { fileName: 'alpha.xlsx', createdAt: '2026-12-01T08:00:00.000Z' });
    seedJob(user.id, 'job_beta', {
      fileName: 'beta.xlsx',
      status: 'failed',
      createdAt: '2026-12-02T08:00:00.000Z',
    });

    const failed = await agent.get('/api/jobs').query({ status: 'failed' });
    expect(failed.status).toBe(200);
    expect(failed.body.data.map((entry) => entry.id)).toEqual(['job_beta']);
    expect(failed.body.stats.total).toBe(2);

    const search = await agent.get('/api/jobs').query({ search: 'ALPHA' });
    expect(search.body.data.map((entry) => entry.id)).toEqual(['job_alpha']);

    const oldest = await agent.get('/api/jobs').query({ sort: 'oldest' });
    expect(oldest.body.data.map((entry) => entry.id)).toEqual(['job_alpha', 'job_beta']);

    const firstPage = await agent.get('/api/jobs').query({ limit: 1, page: 1 });
    expect(firstPage.body.data.map((entry) => entry.id)).toEqual(['job_beta']);
    expect(firstPage.body.pagination).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const secondPage = await agent.get('/api/jobs').query({ limit: 1, page: 2 });
    expect(secondPage.body.data.map((entry) => entry.id)).toEqual(['job_alpha']);
  });

  it('rejects invalid query parameters', async () => {
    const { agent } = await signedInAgent();

    const response = await agent.get('/api/jobs').query({ status: 'exploded', page: 0 });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_QUERY');
    expect(Array.isArray(response.body.details)).toBe(true);
  });

  it('never lists another user’s jobs', async () => {
    const { agent } = await signedInAgent();
    seedJob('another-user-id', 'job_private');

    const response = await agent.get('/api/jobs');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.stats.total).toBe(0);
  });
});
