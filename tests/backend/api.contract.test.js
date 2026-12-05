import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';

/**
 * P8.2 — API contract + access-control matrix.
 *
 * The CONTRACT table is the single source of truth for every endpoint the API
 * exposes. Two static gates keep it honest: every `router.<method>()` declared
 * in the modules must have an entry, and the table may never list a route the
 * app no longer serves. The dynamic tests then walk the table and assert the
 * negative access case for each access class, so a new route cannot ship
 * without an unauthenticated/role rejection.
 */
const MODULES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../backend/src/modules',
);

const MOUNTS = {
  'auth/auth.routes.js': '/api/auth',
  'converter/converter.routes.js': '/api/converter',
  'converter/jobs.routes.js': '/api/jobs',
  'storage/storage.routes.js': '/api/files',
  'admin/admin.routes.js': '/api/admin',
  'account/account.routes.js': '/api/account',
  'consents/consent.routes.js': '/api/consents',
  'reports/report.routes.js': '/api/reports',
};

// access: public (no session needed) | session (guest session allowed, scoped)
//       | user (registered session required) | admin (admin role required)
const CONTRACT = {
  // Inline app routes
  'GET /api/health': 'public',
  'GET /api/system/status': 'public',

  // Auth
  'POST /api/auth/google': 'public',
  'GET /api/auth/google': 'public',
  'GET /api/auth/google/callback': 'public',
  'POST /api/auth/admin/login': 'public',
  'GET /api/auth/admin/lockout-status': 'public',
  'POST /api/auth/admin/recovery': 'public',
  'POST /api/auth/admin/reset': 'public',
  'GET /api/auth/csrf': 'public',
  'GET /api/auth/me': 'session',
  'POST /api/auth/logout': 'session',

  // Converter (guest sessions may convert)
  'POST /api/converter/upload': 'session',
  'POST /api/converter/discard': 'session',
  'POST /api/converter/inspect': 'session',
  'POST /api/converter/jobs': 'session',
  'POST /api/converter/jobs/:jobId/retry': 'session',
  'POST /api/converter/excel-to-json': 'session',
  'POST /api/converter/json-to-excel': 'session',
  'POST /api/converter/excel-to-bson': 'session',
  'POST /api/converter/extract-js-data': 'session',

  // Stored files
  'GET /api/files/download/:filename': 'user',

  // Jobs
  'GET /api/jobs': 'user',
  'GET /api/jobs/status/:jobId': 'session',
  'GET /api/jobs/download/:jobId': 'session',
  'GET /api/jobs/original/:jobId': 'session',
  'POST /api/jobs/cancel/:jobId': 'session',
  'DELETE /api/jobs/:jobId/original': 'user',
  'DELETE /api/jobs/:jobId/output': 'user',
  'DELETE /api/jobs': 'user',
  'DELETE /api/jobs/:jobId': 'user',

  // Admin console
  'GET /api/admin/dashboard': 'admin',
  'GET /api/admin/metrics': 'admin',
  'GET /api/admin/users': 'admin',
  'GET /api/admin/users/export': 'admin',
  'GET /api/admin/users/:userId': 'admin',
  'POST /api/admin/users/:userId/suspend': 'admin',
  'POST /api/admin/users/:userId/reactivate': 'admin',
  'DELETE /api/admin/users/:userId': 'admin',
  'GET /api/admin/conversions': 'admin',
  'GET /api/admin/conversions/export': 'admin',
  'GET /api/admin/conversions/:jobId': 'admin',
  'GET /api/admin/failures': 'admin',
  'GET /api/admin/logs/security': 'admin',
  'GET /api/admin/logs/security/export': 'admin',
  'GET /api/admin/logs/admin': 'admin',
  'GET /api/admin/reports': 'admin',
  'GET /api/admin/reports/:reportId': 'admin',
  'PATCH /api/admin/reports/:reportId': 'admin',
  'GET /api/admin/config': 'admin',
  'PUT /api/admin/config': 'admin',
  'POST /api/admin/config/maintenance': 'admin',
  'POST /api/admin/config/reset': 'admin',
  'GET /api/admin/system': 'admin',

  // Account
  'GET /api/account': 'user',
  'GET /api/account/sessions': 'user',
  'DELETE /api/account/sessions/:sid': 'user',
  'POST /api/account/sessions/revoke-others': 'user',
  'POST /api/account/sessions/revoke-all': 'user',
  'POST /api/account/reauthenticate': 'user',
  'DELETE /api/account': 'user',

  // Consents (identity = account or guest session)
  'GET /api/consents/current': 'session',
  'GET /api/consents/history': 'session',
  'POST /api/consents/accept': 'session',

  // User reports
  'GET /api/reports': 'user',
  'POST /api/reports': 'user',
};

function discoverRoutes() {
  const found = new Set();
  const unmounted = [];

  for (const dir of fs.readdirSync(MODULES_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const file of fs.readdirSync(path.join(MODULES_DIR, dir.name))) {
      if (!file.endsWith('.routes.js')) continue;
      const key = `${dir.name}/${file}`;
      const source = fs.readFileSync(path.join(MODULES_DIR, dir.name, file), 'utf8');
      const declaration = /router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;
      const declarations = [...source.matchAll(declaration)];
      // Empty route stubs (e.g. history.routes.js) legitimately expose nothing.
      if (declarations.length === 0) continue;

      const mount = MOUNTS[key];
      if (!mount) {
        unmounted.push(key);
        continue;
      }
      for (const match of declarations) {
        const [, method, routePath] = match;
        found.add(`${method.toUpperCase()} ${mount}${routePath === '/' ? '' : routePath}`);
      }
    }
  }

  return { routes: found, unmounted };
}

function samplePath(routePath) {
  return routePath
    .replace(':filename', 'contract-probe.xlsx')
    .replace(':jobId', 'job_contract_probe')
    .replace(':sid', 'contract-sid-probe')
    .replace(':userId', '507f1f77bcf86cd799439011')
    .replace(':reportId', 'rpt_contract_probe');
}

function entriesByAccess(access) {
  return Object.entries(CONTRACT)
    .filter(([, value]) => value === access)
    .map(([route]) => route);
}

async function send(app, route) {
  const [method, routePath] = route.split(' ');
  const req = request(app)[method.toLowerCase()](samplePath(routePath));
  if (method !== 'GET') req.send({});
  return req;
}

let app;

beforeAll(async () => {
  const { loadApp } = await import('../helpers/api.js');
  app = await loadApp();
});

describe('API contract inventory', () => {
  it('declares a contract entry for every registered route', () => {
    const { routes, unmounted } = discoverRoutes();
    expect(unmounted).toEqual([]);

    const undeclared = [...routes].filter((route) => !CONTRACT[route]).sort();
    expect(undeclared).toEqual([]);
  });

  it('keeps no stale entries for routes the app no longer serves', () => {
    const { routes } = discoverRoutes();
    const inline = ['GET /api/health', 'GET /api/system/status'];
    const stale = Object.keys(CONTRACT)
      .filter((route) => !routes.has(route) && !inline.includes(route))
      .sort();
    expect(stale).toEqual([]);
  });

  it('serves the documented public contract shapes', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ status: 'ok', service: expect.any(String) });
    expect(health.body.limits).toHaveProperty('maxFileSize');

    const system = await request(app).get('/api/system/status');
    expect(system.status).toBe(200);
    expect(system.body.success).toBe(true);
    expect(system.body.data).toHaveProperty('maintenanceMode');

    const csrf = await request(app).get('/api/auth/csrf');
    expect(csrf.status).toBe(200);
    expect(csrf.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);

    const me = await request(app).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.authenticated).toBe(false);
    expect(me.body.user.role).toBe('guest');

    const consent = await request(app).get('/api/consents/current');
    expect(consent.status).toBe(200);
    expect(consent.body.success).toBe(true);
    expect(consent.body.data).toHaveProperty('currentVersion');
  });
});

describe('access-control matrix', () => {
  it('rejects every authenticated (user) route for anonymous callers with 401', async () => {
    const failures = [];
    for (const route of entriesByAccess('user')) {
      const response = await send(app, route);
      if (response.status !== 401 || response.body.error !== 'UNAUTHORIZED') {
        failures.push(`${route} → ${response.status} ${response.body?.error || ''}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('rejects every admin route for guests (401) and registered users (403)', async () => {
    const { loginMockUser } = await import('../helpers/api.js');
    const userAgent = request.agent(app);
    await loginMockUser(userAgent);

    const failures = [];
    for (const route of entriesByAccess('admin')) {
      const [method, routePath] = route.split(' ');
      const guest = await send(app, route);
      if (guest.status !== 401) {
        failures.push(`guest ${route} → ${guest.status} ${guest.body?.error || ''}`);
      }

      const registered = await userAgent[method.toLowerCase()](samplePath(routePath)).send({});
      if (registered.status !== 403 || registered.body.error !== 'FORBIDDEN') {
        failures.push(`registered ${route} → ${registered.status} ${registered.body?.error || ''}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('lets the admin read every admin GET surface', async () => {
    const { loginMockAdmin } = await import('../helpers/api.js');
    const adminAgent = request.agent(app);
    await loginMockAdmin(adminAgent);

    const failures = [];
    for (const route of entriesByAccess('admin')) {
      const [method, routePath] = route.split(' ');
      if (method !== 'GET') continue;

      const response = await adminAgent.get(samplePath(routePath));
      const expected = routePath.includes(':') ? 404 : 200;
      // CSV exports and detail lookups must answer without auth failures.
      if (response.status !== expected) {
        failures.push(`${route} → ${response.status} (expected ${expected})`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('keeps guest-reachable (session) routes free of server errors', async () => {
    const failures = [];
    for (const route of entriesByAccess('session')) {
      const response = await send(app, route);
      if (response.status >= 500) {
        failures.push(`${route} → ${response.status} ${response.body?.error || ''}`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('unknown surface contract', () => {
  it('returns the standard NOT_FOUND envelope for unknown routes and methods', async () => {
    const unknown = await request(app).get('/api/does-not-exist');
    expect(unknown.status).toBe(404);
    expect(unknown.body.error).toBe('NOT_FOUND');
    expect(unknown.body.requestId).toBeTruthy();
    expect(JSON.stringify(unknown.body)).not.toMatch(/stack/i);

    const wrongMethod = await request(app).put('/api/jobs');
    expect(wrongMethod.status).toBe(404);
    expect(wrongMethod.body.error).toBe('NOT_FOUND');
  });
});
