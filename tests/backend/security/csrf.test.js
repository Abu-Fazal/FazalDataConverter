import express from 'express';
import session from 'express-session';
import request from 'supertest';
import { loadApp } from '../../helpers/api.js';
import {
  createCsrfProtection,
  issueCsrfToken,
} from '../../../backend/src/core/middleware/csrf.middleware.js';

const ALLOWED_ORIGIN = 'http://localhost:5173';

function mockReq({ method = 'POST', origin, referer, token, sessionToken } = {}) {
  const headers = {};
  if (origin) headers.origin = origin;
  if (referer) headers.referer = referer;
  if (token) headers['x-csrf-token'] = token;

  return {
    method,
    originalUrl: '/api/test',
    ip: '127.0.0.1',
    session: sessionToken ? { csrfToken: sessionToken } : {},
    get(name) {
      return headers[String(name).toLowerCase()];
    },
  };
}

function mockRes() {
  const status = vi.fn().mockReturnThis();
  const json = vi.fn().mockReturnThis();
  return { status, json };
}

describe('csrf middleware', () => {
  const protect = createCsrfProtection({ allowedOrigins: [ALLOWED_ORIGIN], enabled: true });
  const inspectOnly = createCsrfProtection({ allowedOrigins: [ALLOWED_ORIGIN], enabled: false });

  it('lets safe methods through without a token', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      const next = vi.fn();
      protect(mockReq({ method }), mockRes(), next);
      expect(next).toHaveBeenCalled();
    }
  });

  it('rejects state-changing requests without a token', () => {
    const res = mockRes();
    const next = vi.fn();

    protect(mockReq({ method: 'POST' }), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'CSRF_TOKEN_INVALID' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a mismatched token', () => {
    const res = mockRes();
    const next = vi.fn();

    protect(
      mockReq({ token: 'a'.repeat(64), sessionToken: 'b'.repeat(64) }),
      res,
      next,
    );

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts a matching token from an allowed origin', () => {
    const token = 'c'.repeat(64);
    const res = mockRes();
    const next = vi.fn();

    protect(
      mockReq({ origin: ALLOWED_ORIGIN, token, sessionToken: token }),
      res,
      next,
    );

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects a foreign origin even with a valid token', () => {
    const token = 'd'.repeat(64);
    const res = mockRes();
    const next = vi.fn();

    protect(
      mockReq({ origin: 'https://evil.example', token, sessionToken: token }),
      res,
      next,
    );

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'CSRF_ORIGIN_REJECTED' }));
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a foreign Referer when Origin is absent', () => {
    const res = mockRes();
    const next = vi.fn();

    protect(mockReq({ referer: 'https://evil.example/attack.html' }), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'CSRF_ORIGIN_REJECTED' }));
  });

  it('still rejects foreign origins when token checks are disabled', () => {
    const res = mockRes();
    const next = vi.fn();

    inspectOnly(mockReq({ origin: 'https://evil.example' }), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: 'CSRF_ORIGIN_REJECTED' }));
  });

  it('issues one stable random token per session', () => {
    const req = { session: {} };
    const first = issueCsrfToken(req);
    const second = issueCsrfToken(req);

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
  });
});

describe('csrf token flow (express session)', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use(
      session({
        name: 'csrf.test.sid',
        secret: 'csrf-test-session-secret-32-characters',
        resave: false,
        saveUninitialized: true,
      }),
    );
    app.use(createCsrfProtection({ allowedOrigins: [ALLOWED_ORIGIN], enabled: true }));
    app.get('/token', (req, res) => res.status(200).json({ token: issueCsrfToken(req) }));
    app.post('/action', (req, res) => res.status(200).json({ ok: true }));
  });

  it('accepts a token obtained from the session endpoint', async () => {
    const agent = request.agent(app);
    const issued = await agent.get('/token');
    expect(issued.status).toBe(200);

    const rejected = await agent
      .post('/action')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ value: 1 });
    expect(rejected.status).toBe(403);

    const accepted = await agent
      .post('/action')
      .set('Origin', ALLOWED_ORIGIN)
      .set('X-CSRF-Token', issued.body.token)
      .send({ value: 1 });
    expect(accepted.status).toBe(200);
  });

  it('rejects a cross-origin post before token checks', async () => {
    const agent = request.agent(app);
    const issued = await agent.get('/token');

    const response = await agent
      .post('/action')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', issued.body.token)
      .send({ value: 1 });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('CSRF_ORIGIN_REJECTED');
  });
});

describe('csrf endpoint wiring', () => {
  let app;

  beforeAll(async () => {
    app = await loadApp();
  });

  it('exposes a session-scoped token through /api/auth/csrf', async () => {
    const agent = request.agent(app);
    const first = await agent.get('/api/auth/csrf');
    const second = await agent.get('/api/auth/csrf');

    expect(first.status).toBe(200);
    expect(first.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);
    expect(second.body.csrfToken).toBe(first.body.csrfToken);
  });

  it('allows the CSRF header in CORS preflight', async () => {
    const response = await request(app)
      .options('/api/auth/google')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-csrf-token');

    expect(response.headers['access-control-allow-headers']).toMatch(/x-csrf-token/i);
  });
});
