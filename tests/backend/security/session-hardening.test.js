import request from 'supertest';
import { loadApp, loginMockAdmin, loginMockUser } from '../../helpers/api.js';
import { regenerateUserSession } from '../../../backend/src/modules/auth/auth.service.js';

const CHROME_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36';
const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15) Firefox/121.0';

let app;

beforeAll(async () => {
  app = await loadApp();
});

async function guestSessionId(agent) {
  const response = await agent.get('/api/auth/me');
  expect(response.status).toBe(200);
  expect(response.body.authenticated).toBe(false);
  return response.body.user.sessionId;
}

function sessionCookie(response) {
  const cookies = response.headers['set-cookie'] || [];
  return cookies.find((cookie) => cookie.startsWith('fdc.sid=')) || '';
}

describe('session fixation defense', () => {
  it('rotates the session id when a Google user signs in', async () => {
    const agent = request.agent(app);
    const before = await guestSessionId(agent);

    const login = await agent
      .post('/api/auth/google')
      .set('User-Agent', CHROME_WINDOWS)
      .send({ credential: 'mock-credential' });
    expect(login.status).toBe(200);

    const sessions = await agent.get('/api/account/sessions');
    expect(sessions.status).toBe(200);
    expect(sessions.body.currentSessionId).toBeTruthy();
    expect(sessions.body.currentSessionId).not.toBe(before);

    const me = await agent.get('/api/auth/me');
    expect(me.body.authenticated).toBe(true);
  });

  it('rotates the session id when the admin signs in', async () => {
    const agent = request.agent(app);
    const before = await guestSessionId(agent);

    const user = await loginMockAdmin(agent);
    expect(user.role).toBe('admin');

    const sessions = await agent.get('/api/account/sessions');
    expect(sessions.status).toBe(200);
    expect(sessions.body.currentSessionId).toBeTruthy();
    expect(sessions.body.currentSessionId).not.toBe(before);

    const me = await agent.get('/api/auth/me');
    expect(me.body.authenticated).toBe(true);
    expect(me.body.user.role).toBe('admin');
  });

  it('issues a fresh CSRF token for the rotated session', async () => {
    const agent = request.agent(app);
    const before = await agent.get('/api/auth/csrf');
    expect(before.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);

    await loginMockUser(agent);

    const after = await agent.get('/api/auth/csrf');
    expect(after.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);
    expect(after.body.csrfToken).not.toBe(before.body.csrfToken);
  });

  it('keeps guest uploads across login and drops other session state', async () => {
    let session = {
      uploads: ['/tmp/guest-file-1.xlsx', '/tmp/guest-file-2.json'],
      csrfToken: 'f'.repeat(64),
      regenerate(callback) {
        session = {};
        req.session = session;
        req.sessionID = 'rotated-session-id';
        callback();
      },
    };

    const req = {
      session,
      sessionID: 'guest-session-id',
      headers: { 'user-agent': CHROME_WINDOWS },
      ip: '203.0.113.9',
    };

    await regenerateUserSession(req, {
      id: '507f1f77bcf86cd799439011',
      email: 'user@example.com',
      name: 'Demo User',
      role: 'registered',
    });

    expect(req.sessionID).toBe('rotated-session-id');
    expect(req.session.uploads).toEqual(['/tmp/guest-file-1.xlsx', '/tmp/guest-file-2.json']);
    expect(req.session.csrfToken).toBeUndefined();
    expect(req.session.sid).toBe('rotated-session-id');
    expect(req.session.user).toEqual(
      expect.objectContaining({ id: '507f1f77bcf86cd799439011', email: 'user@example.com' }),
    );
  });

  it('sets hardened session cookie flags on login', async () => {
    const response = await request(app)
      .post('/api/auth/google')
      .set('User-Agent', CHROME_WINDOWS)
      .send({ credential: 'mock-credential' });

    expect(response.status).toBe(200);
    const cookie = sessionCookie(response);
    expect(cookie).toMatch(/fdc\.sid=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
  });
});

describe('global logout', () => {
  it('revokes every device session including the current one', async () => {
    const first = request.agent(app);
    const second = request.agent(app);

    await first.post('/api/auth/google').set('User-Agent', CHROME_WINDOWS).send({ credential: 'mock-credential' });
    await second.post('/api/auth/google').set('User-Agent', FIREFOX_MAC).send({ credential: 'mock-credential' });

    const response = await first.post('/api/account/sessions/revoke-all');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.revoked).toBeGreaterThanOrEqual(2);

    const cleared = sessionCookie(response);
    expect(cleared).toMatch(/fdc\.sid=;/);
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/i);

    expect((await first.get('/api/auth/me')).body.authenticated).toBe(false);
    expect((await second.get('/api/auth/me')).body.authenticated).toBe(false);
  });

  it('requires authentication', async () => {
    const response = await request(app).post('/api/account/sessions/revoke-all');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHORIZED');
  });
});
