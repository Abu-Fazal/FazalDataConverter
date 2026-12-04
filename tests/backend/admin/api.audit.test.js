import request from 'supertest';
import { loadApp, loginMockUser, loginMockAdmin } from '../../helpers/api.js';

let app;
let adminAgent;
let userAgent;
let targetUser;
let reportId;

beforeAll(async () => {
  app = await loadApp();

  adminAgent = request.agent(app);
  await loginMockAdmin(adminAgent);

  userAgent = request.agent(app);
  targetUser = await loginMockUser(userAgent);

  // Seed the trail with one of each sensitive action the audit log records.
  await adminAgent.get('/api/admin/users/export');
  await adminAgent.get('/api/admin/conversions/export');
  await adminAgent.get('/api/admin/logs/security/export');

  const current = (await adminAgent.get('/api/admin/config')).body.data;
  await adminAgent.put('/api/admin/config').send({
    ...current.settings,
    maintenanceMode: false,
  });
  await adminAgent
    .post('/api/admin/config/maintenance')
    .send({ enabled: true, consent: true, message: 'Audit test window.' });
  await adminAgent
    .post('/api/admin/config/maintenance')
    .send({ enabled: false, consent: true });

  const submitted = await userAgent.post('/api/reports').send({
    subject: 'Audit trail probe',
    message: 'This report exists only to exercise the audit trail.',
  });
  reportId = submitted.body.data.id;
  await adminAgent
    .patch(`/api/admin/reports/${reportId}`)
    .send({ status: 'in_review', adminNotes: 'Triaged by audit test.' });

  const list = await adminAgent.get('/api/admin/users');
  const target = list.body.data.find((user) => user.email === targetUser.email);
  await adminAgent
    .post(`/api/admin/users/${target.publicId}/suspend`)
    .send({ reason: 'Audit test suspension' });
  await adminAgent.post(`/api/admin/users/${target.publicId}/reactivate`);

  await adminAgent.post('/api/admin/config/reset').send({ consent: true });
});

afterAll(async () => {
  await adminAgent?.post('/api/admin/config/maintenance').send({
    enabled: false,
    consent: true,
  });
});

describe('admin audit log access', () => {
  it('rejects guests and non-admin callers', async () => {
    const guest = await request(app).get('/api/admin/logs/admin');
    expect(guest.status).toBe(401);

    const agent = request.agent(app);
    await loginMockUser(agent);
    const registered = await agent.get('/api/admin/logs/admin');
    expect(registered.status).toBe(403);
  });
});

describe('admin audit log entries', () => {
  it('lists recorded sensitive actions newest-first with action types', async () => {
    const response = await adminAgent.get('/api/admin/logs/admin?pageSize=100');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.total).toBeGreaterThanOrEqual(9);
    expect(response.body.actionTypes.length).toBeGreaterThan(0);

    const actionTypes = response.body.data.map((entry) => entry.actionType);
    expect(actionTypes).toEqual(
      expect.arrayContaining([
        'USER_EXPORTED',
        'JOBS_EXPORTED',
        'SECURITY_LOG_EXPORTED',
        'CONFIG_UPDATED',
        'MAINTENANCE_TOGGLED',
        'REPORT_STATUS_UPDATED',
        'USER_SUSPENDED',
        'USER_REACTIVATED',
        'CONFIG_RESET',
      ]),
    );

    const timestamps = response.body.data.map((entry) => new Date(entry.timestamp).getTime());
    const sorted = [...timestamps].sort((a, b) => b - a);
    expect(timestamps).toEqual(sorted);

    const entry = response.body.data[0];
    expect(entry).toMatchObject({
      id: expect.any(String),
      actionType: expect.any(String),
      adminEmail: expect.any(String),
      timestamp: expect.any(String),
    });
  });

  it('filters by action type', async () => {
    const response = await adminAgent.get('/api/admin/logs/admin?actionType=USER_SUSPENDED');

    expect(response.status).toBe(200);
    expect(response.body.total).toBeGreaterThanOrEqual(1);
    expect(response.body.data.every((entry) => entry.actionType === 'USER_SUSPENDED')).toBe(true);
    expect(response.body.data[0].resourceType).toBe('user');
    expect(response.body.data[0].metadata.reason).toBe('Audit test suspension');
  });

  it('filters by time range', async () => {
    const response = await adminAgent.get('/api/admin/logs/admin?range=24h');
    expect(response.status).toBe(200);
    expect(response.body.total).toBeGreaterThanOrEqual(9);

    const stale = await adminAgent.get('/api/admin/logs/admin?range=30d&actionType=USER_EXPORTED');
    expect(stale.status).toBe(200);
  });

  it('paginates results', async () => {
    const first = await adminAgent.get('/api/admin/logs/admin?page=1&pageSize=2');
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.total).toBeGreaterThanOrEqual(9);
    expect(first.body.pageSize).toBe(2);

    const second = await adminAgent.get('/api/admin/logs/admin?page=2&pageSize=2');
    expect(second.body.data).toHaveLength(2);
    expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
  });

  it('validates filter inputs', async () => {
    const badAction = await adminAgent.get('/api/admin/logs/admin?actionType=NOT_REAL');
    expect(badAction.status).toBe(400);
    expect(badAction.body.error).toBe('INVALID_REQUEST');

    const badRange = await adminAgent.get('/api/admin/logs/admin?range=forever');
    expect(badRange.status).toBe(400);

    const badPage = await adminAgent.get('/api/admin/logs/admin?page=0');
    expect(badPage.status).toBe(400);
  });

  it('is read-only', async () => {
    const overwrite = await adminAgent.put('/api/admin/logs/admin').send({ actionType: 'TAMPERED' });
    expect(overwrite.status).toBe(404);

    const erase = await adminAgent.delete('/api/admin/logs/admin');
    expect(erase.status).toBe(404);
  });
});
