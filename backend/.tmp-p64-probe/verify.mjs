const BASE = 'http://127.0.0.1:5099';

class Client {
  constructor() {
    this.cookie = '';
  }

  async req(method, path, body) {
    const headers = { Origin: 'http://localhost:5173' };
    if (body) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    for (const c of setCookie) {
      const pair = c.split(';')[0];
      if (pair.startsWith('fdc.sid=')) this.cookie = pair;
    }
    let json = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, body: json, setCookie };
  }

  async csrf() {
    const r = await this.req('GET', '/api/auth/csrf');
    return r.body?.csrfToken;
  }

  async post(path, body) {
    const token = await this.csrf();
    const headers = { 'X-CSRF-Token': token, Origin: 'http://localhost:5173' };
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, {
      method: 'POST',
      headers: { ...headers, Cookie: this.cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.getSetCookie?.() ?? [];
    for (const c of setCookie) {
      const pair = c.split(';')[0];
      if (pair.startsWith('fdc.sid=')) this.cookie = pair;
    }
    let json = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, body: json, setCookie };
  }
}

const results = {};

const a = new Client();
const guest = await a.req('GET', '/api/auth/me');
results.guestSessionId = guest.body?.user?.sessionId;

const loginA = await a.post('/api/auth/google', { credential: 'mock-credential' });
results.loginA = loginA.status;

const meA = await a.req('GET', '/api/auth/me');
results.meAAuthenticated = meA.body?.authenticated;

const sessions = await a.req('GET', '/api/account/sessions');
results.rotated = Boolean(results.guestSessionId) && sessions.body?.currentSessionId !== results.guestSessionId;
results.visibleSessions = sessions.body?.total;

const b = new Client();
results.loginB = (await b.post('/api/auth/google', { credential: 'mock-credential' })).status;

const revokeAll = await a.post('/api/account/sessions/revoke-all', {});
results.revokeAllStatus = revokeAll.status;
results.revokeAllBody = revokeAll.body;
results.currentCookieCleared = revokeAll.setCookie.some(
  (c) => c.startsWith('fdc.sid=;') && /Expires=Thu, 01 Jan 1970/i.test(c),
);

results.aAfter = (await a.req('GET', '/api/auth/me')).body?.authenticated;
results.bAfter = (await b.req('GET', '/api/auth/me')).body?.authenticated;

console.log(JSON.stringify(results, null, 2));
