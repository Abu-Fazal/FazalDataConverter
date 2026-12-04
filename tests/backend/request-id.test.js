import request from 'supertest';
import { loadApp } from '../helpers/api.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let app;

beforeAll(async () => {
  app = await loadApp();
});

describe('request id propagation (P0.3)', () => {
  it('adds a generated id to the response header and the error envelope', async () => {
    const response = await request(app).get('/api/no-such-route');

    const headerId = response.headers['x-request-id'];
    expect(headerId).toMatch(UUID_V4);
    expect(response.body.requestId).toBe(headerId);
    expect(response.body.success).toBe(false);
    expect(response.body.error).toBe('NOT_FOUND');
  });

  it('honours a well-formed inbound X-Request-Id', async () => {
    const response = await request(app)
      .get('/api/no-such-route')
      .set('X-Request-Id', 'trace-abc-123456');

    expect(response.headers['x-request-id']).toBe('trace-abc-123456');
    expect(response.body.requestId).toBe('trace-abc-123456');
  });

  it('replaces an unsafe inbound id instead of echoing it', async () => {
    const response = await request(app)
      .get('/api/no-such-route')
      .set('X-Request-Id', 'bad id with spaces!');

    expect(response.headers['x-request-id']).toMatch(UUID_V4);
    expect(response.headers['x-request-id']).not.toBe('bad id with spaces!');
  });

  it('stamps requestId and success on route-level error responses', async () => {
    const response = await request(app).get('/api/account');

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHORIZED');
    expect(response.body.success).toBe(false);
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });

  it('returns INVALID_JSON for malformed bodies without a stack trace', async () => {
    const response = await request(app)
      .post('/api/auth/admin/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error).toBe('INVALID_JSON');
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
    expect(JSON.stringify(response.body)).not.toContain('at ');
  });
});
