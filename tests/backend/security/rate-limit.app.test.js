import request from 'supertest';

// Rate limiting is disabled by default in the test environment; this file opts
// back in to verify the real app wiring for the auth and conversion limiters.
process.env.RATE_LIMIT = 'on';

let app;

beforeAll(async () => {
  const { loadApp } = await import('../../helpers/api.js');
  app = await loadApp();
});

describe('Auth endpoint limiter (app wiring)', () => {
  it('blocks the 11th sign-in attempt in the window with 429', async () => {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/google')
        .send({ credential: 'dev-mock-credential' });
      expect(response.status).toBe(200);
    }

    const blocked = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'dev-mock-credential' });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeDefined();

    const { adminStore } = await import('../../../backend/src/modules/admin/adminStore.js');
    const events = adminStore.listSecurityLogs({ eventType: 'AUTH_RATE_LIMITED' });
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].metadata.limiter).toBe('auth');
    expect(events[0].metadata.path).toBe('/api/auth/google');
  }, 30_000);
});

describe('Conversion endpoint limiter (app wiring)', () => {
  it('blocks the 61st conversion request in the window with 429', async () => {
    for (let attempt = 1; attempt <= 60; attempt += 1) {
      const response = await request(app).post('/api/converter/inspect').send({});
      expect(response.status).toBe(400);
    }

    const blocked = await request(app).post('/api/converter/inspect').send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('RATE_LIMITED');
  }, 30_000);
});
