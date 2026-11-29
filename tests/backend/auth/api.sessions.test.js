import request from 'supertest';
import { loadApp } from '../../helpers/api.js';

const CHROME_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36';
const FIREFOX_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15) Firefox/121.0';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1) Safari/604.1';

let app;

beforeAll(async () => {
  app = await loadApp();
});

function loginAs(agent, userAgent) {
  return agent
    .post('/api/auth/google')
    .set('User-Agent', userAgent)
    .send({ credential: 'mock-credential' });
}

describe('multi-device session management', () => {
  it('requires authentication', async () => {
    const response = await request(app).get('/api/account/sessions');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHORIZED');
  });

  it('lists every active device session for the signed-in user', async () => {
    const laptop = request.agent(app);
    const phone = request.agent(app);

    await loginAs(laptop, CHROME_WINDOWS);
    await loginAs(phone, SAFARI_IPHONE);

    const response = await laptop.get('/api/account/sessions');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.currentSessionId).toBeTruthy();
    expect(response.body.sessions.length).toBeGreaterThanOrEqual(2);

    const devices = response.body.sessions.map((session) => session.device);
    expect(devices).toEqual(expect.arrayContaining(['Chrome on Windows', 'Safari on iOS']));

    const current = response.body.sessions.find((session) => session.current);
    expect(current.device).toBe('Chrome on Windows');

    const other = response.body.sessions.find((session) => session.device === 'Safari on iOS');
    expect(other.id).toBeTruthy();
    expect(other.id).not.toBe(current.id);
    expect(other.lastSeenAt).toBeTruthy();
  });

  it('includes the session list in the account overview', async () => {
    const agent = request.agent(app);
    await loginAs(agent, CHROME_WINDOWS);

    const response = await agent.get('/api/account');

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.sessions)).toBe(true);
    expect(response.body.sessions.some((session) => session.current)).toBe(true);
  });

  it('revokes another device session without ending the current one', async () => {
    const laptop = request.agent(app);
    const phone = request.agent(app);

    await loginAs(laptop, CHROME_WINDOWS);
    await loginAs(phone, SAFARI_IPHONE);

    const list = await laptop.get('/api/account/sessions');
    const other = list.body.sessions.find((session) => session.device === 'Safari on iOS');
    expect(other).toBeTruthy();

    const revoked = await laptop.delete(`/api/account/sessions/${encodeURIComponent(other.id)}`);
    expect(revoked.status).toBe(200);
    expect(revoked.body.success).toBe(true);

    const phoneMe = await phone.get('/api/auth/me');
    expect(phoneMe.body.authenticated).toBe(false);

    const laptopMe = await laptop.get('/api/auth/me');
    expect(laptopMe.body.authenticated).toBe(true);
  });

  it('refuses to revoke the current session', async () => {
    const agent = request.agent(app);
    await loginAs(agent, CHROME_WINDOWS);

    const list = await agent.get('/api/account/sessions');
    const current = list.body.sessions.find((session) => session.current);

    const response = await agent.delete(`/api/account/sessions/${encodeURIComponent(current.id)}`);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('CANNOT_REVOKE_CURRENT');
  });

  it('returns 404 for sessions owned by nobody', async () => {
    const agent = request.agent(app);
    await loginAs(agent, CHROME_WINDOWS);

    const response = await agent.delete('/api/account/sessions/unknown-session-id-1234567890');
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('SESSION_NOT_FOUND');
  });

  it('signs out all other devices at once', async () => {
    const first = request.agent(app);
    const second = request.agent(app);

    await loginAs(first, CHROME_WINDOWS);
    await loginAs(second, FIREFOX_MAC);

    const response = await first.post('/api/account/sessions/revoke-others');
    expect(response.status).toBe(200);
    expect(response.body.revoked).toBeGreaterThanOrEqual(1);

    expect((await second.get('/api/auth/me')).body.authenticated).toBe(false);
    expect((await first.get('/api/auth/me')).body.authenticated).toBe(true);
  });
});