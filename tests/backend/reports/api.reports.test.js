import request from 'supertest';
import { loadApp, loginMockAdmin, loginMockUser } from '../../helpers/api.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

describe('user reports', () => {
  it('requires authentication', async () => {
    const get = await request(app).get('/api/reports');
    expect(get.status).toBe(401);

    const post = await request(app).post('/api/reports').send({ subject: 'Broken', message: 'It is broken.' });
    expect(post.status).toBe(401);
  });

  it('rejects a malformed report', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const response = await agent.post('/api/reports').send({ subject: 'No', message: 'short' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REPORT');
  });

  it('submits a report and lists it back for the owner', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const created = await agent.post('/api/reports').send({
      subject: 'Conversion failed on large sheet',
      message: 'The progress screen stalled at 90% for a 20 MB workbook.',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('open');
    expect(created.body.data.id).toBeTruthy();

    const listed = await agent.get('/api/reports');
    expect(listed.status).toBe(200);
    expect(listed.body.data.some((entry) => entry.subject === 'Conversion failed on large sheet')).toBe(true);
  });
});

describe('admin report triage', () => {
  it('lists reports, updates status with notes, and serves detail', async () => {
    const userAgent = request.agent(app);
    await loginMockUser(userAgent);
    const created = await userAgent.post('/api/reports').send({
      subject: 'JSON export missing a column',
      message: 'The converted JSON skipped the last column of the second sheet.',
    });
    expect(created.status).toBe(201);

    const admin = request.agent(app);
    await loginMockAdmin(admin);

    const list = await admin.get('/api/admin/reports?status=open');
    expect(list.status).toBe(200);
    expect(list.body.data.items.some((entry) => entry.subject === 'JSON export missing a column')).toBe(true);
    expect(list.body.data.counts.open).toBeGreaterThanOrEqual(1);

    const updated = await admin
      .patch(`/api/admin/reports/${created.body.data.id}`)
      .send({ status: 'in_review', adminNotes: 'Reproducing with the reported column layout.' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.status).toBe('in_review');
    expect(updated.body.data.adminNotes).toContain('Reproducing');

    const detail = await admin.get(`/api/admin/reports/${created.body.data.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.status).toBe('in_review');

    const invalid = await admin
      .patch(`/api/admin/reports/${created.body.data.id}`)
      .send({ status: 'closed' });
    expect(invalid.status).toBe(400);
  });

  it('returns 404 for an unknown report', async () => {
    const admin = request.agent(app);
    await loginMockAdmin(admin);

    const response = await admin.get('/api/admin/reports/rep_missing');
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('REPORT_NOT_FOUND');
  });
});
