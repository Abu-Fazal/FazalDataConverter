import request from 'supertest';

// CSRF is off by default in tests so the rest of the suite can stay token-free.
// This file opts back in to verify the real app wiring, like rate-limit.app.test.js.
process.env.CSRF_PROTECTION = 'on';

const ALLOWED_ORIGIN = 'http://localhost:5173';

let app;

beforeAll(async () => {
  const { loadApp } = await import('../../helpers/api.js');
  app = await loadApp();
});

describe('CSRF app wiring (P8.2)', () => {
  it('rejects a state-changing request without the session token', async () => {
    const response = await request(app)
      .post('/api/auth/google')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ credential: 'dev-mock-credential' });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('CSRF_TOKEN_INVALID');
  });

  it('rejects a foreign origin even with a valid session token', async () => {
    const agent = request.agent(app);
    const issued = await agent.get('/api/auth/csrf').set('Origin', ALLOWED_ORIGIN);
    expect(issued.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);

    const response = await agent
      .post('/api/auth/google')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', issued.body.csrfToken)
      .send({ credential: 'dev-mock-credential' });

    expect(response.status).toBe(403);
    // The CORS layer may reject a foreign origin before CSRF sees it; either
    // way a cross-origin state-changing request must never reach the route.
    expect(['CORS_REJECTED', 'CSRF_ORIGIN_REJECTED']).toContain(response.body.error);
    expect(response.body.success).toBeFalsy();
  });

  it('accepts the allowed origin plus the issued token', async () => {
    const agent = request.agent(app);
    const issued = await agent.get('/api/auth/csrf').set('Origin', ALLOWED_ORIGIN);

    const response = await agent
      .post('/api/auth/google')
      .set('Origin', ALLOWED_ORIGIN)
      .set('X-CSRF-Token', issued.body.csrfToken)
      .send({ credential: 'dev-mock-credential' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.user.role).toBe('registered');
  });
});
