import request from 'supertest';

vi.mock('../../backend/src/core/observability/health-check.service.js', () => ({
  runHealthChecks: vi.fn(async () => ({
    status: 'unhealthy',
    checks: {
      database: { status: 'down', detail: 'MongoDB readyState 0' },
      storage: { status: 'up' },
    },
  })),
}));

import { loadApp } from '../helpers/api.js';

describe('GET /api/health when a dependency fails', () => {
  let app;

  beforeAll(async () => {
    app = await loadApp();
  });

  it('returns 503 and names the failing dependency', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: 'unhealthy',
      service: 'FazalDataConverter Backend API',
      checks: {
        database: { status: 'down', detail: 'MongoDB readyState 0' },
        storage: { status: 'up' },
      },
    });
    expect(typeof response.body.uptime).toBe('number');
  });
});
