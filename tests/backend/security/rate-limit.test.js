import express from 'express';
import request from 'supertest';
import { createRateLimiter, RATE_LIMITS } from '../../../backend/src/core/middleware/rate-limit.middleware.js';
import { adminStore } from '../../../backend/src/modules/admin/adminStore.js';

function miniApp(limiter, { userIdFromHeader = false } = {}) {
  const app = express();
  if (userIdFromHeader) {
    app.use((req, _res, next) => {
      if (req.get('x-test-user')) req.userId = req.get('x-test-user');
      next();
    });
  }
  app.get('/ping', limiter, (_req, res) => res.status(200).json({ ok: true }));
  return app;
}

describe('Rate limiter factory', () => {
  it('returns 429 with a standard body once the limit is exceeded', async () => {
    const app = miniApp(
      createRateLimiter({ name: 'auth', windowMs: 60_000, max: 2, enabled: true }),
    );

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);

    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toBe('RATE_LIMITED');
    expect(blocked.body.message).toMatch(/Too many requests/i);
    expect(blocked.body.retryAfterSeconds).toBe(60);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.headers.ratelimit).toBeDefined();
  });

  it('writes a security log entry naming the limiter', async () => {
    const app = miniApp(
      createRateLimiter({ name: 'upload', windowMs: 60_000, max: 1, enabled: true }),
    );

    await request(app).get('/ping');
    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);

    const events = adminStore.listSecurityLogs({ eventType: 'UPLOAD_RATE_LIMITED' });
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].outcome).toBe('Blocked (Rate Limit)');
    expect(events[0].sourceIp).toBeDefined();
    expect(events[0].metadata.limiter).toBe('upload');
    expect(events[0].metadata.path).toBe('/ping');
  });

  it('uses the standard preset windows when overrides are omitted', () => {
    expect(RATE_LIMITS.auth.max).toBeLessThan(RATE_LIMITS.conversion.max);
    expect(RATE_LIMITS.conversion.max).toBeLessThan(RATE_LIMITS.general.max);
    expect(RATE_LIMITS.upload.windowMs).toBe(15 * 60 * 1000);
  });

  it('keys authenticated traffic per user instead of per IP', async () => {
    const app = miniApp(
      createRateLimiter({ name: 'conversion', windowMs: 60_000, max: 1, enabled: true }),
      { userIdFromHeader: true },
    );

    expect((await request(app).get('/ping').set('X-Test-User', 'user_a')).status).toBe(200);
    expect((await request(app).get('/ping').set('X-Test-User', 'user_a')).status).toBe(429);
    // A different account keeps its own budget even from the same IP.
    expect((await request(app).get('/ping').set('X-Test-User', 'user_b')).status).toBe(200);
  });

  it('is a pass-through when disabled (test-suite default)', async () => {
    const app = miniApp(
      createRateLimiter({ name: 'general', windowMs: 60_000, max: 1, enabled: false }),
    );

    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).get('/ping')).status).toBe(200);
    }
    expect((await request(app).get('/ping')).headers.ratelimit).toBeUndefined();
  });

  it('does not count CORS preflights', async () => {
    const app = express();
    app.use(
      createRateLimiter({ name: 'general', windowMs: 60_000, max: 1, enabled: true }),
    );
    app.options('/ping', (_req, res) => res.status(204).end());
    app.get('/ping', (_req, res) => res.status(200).json({ ok: true }));

    expect((await request(app).options('/ping')).status).toBe(204);
    expect((await request(app).options('/ping')).status).toBe(204);
    expect((await request(app).get('/ping')).status).toBe(200);
  });
});
