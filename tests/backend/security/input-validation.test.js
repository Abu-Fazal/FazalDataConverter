import request from 'supertest';
import { loadApp, loginMockAdmin, loginMockUser } from '../../helpers/api.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

describe('input validation (P6.5)', () => {
  it('rejects a non-string Google credential', async () => {
    const response = await request(app).post('/api/auth/google').send({ credential: 12345 });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('MISSING_CREDENTIAL');
  });

  it('rejects a non-string temp id on the legacy Excel-to-JSON route', async () => {
    const response = await request(app).post('/api/converter/excel-to-json').send({ tempId: 42 });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
    expect(Array.isArray(response.body.details)).toBe(true);
  });

  it('keeps the MISSING_PARAM contract when tempId is absent', async () => {
    const response = await request(app).post('/api/converter/excel-to-json').send({});
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('MISSING_PARAM');
  });

  it('rejects an oversized legacy Excel-to-BSON temp id', async () => {
    const response = await request(app)
      .post('/api/converter/excel-to-bson')
      .send({ tempId: 'a'.repeat(256) });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
  });

  it('rejects a non-string output filename on JSON-to-Excel', async () => {
    const response = await request(app)
      .post('/api/converter/json-to-excel')
      .send({ jsonData: [{ a: 1 }], outputFilename: 7 });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
  });

  it('rejects a non-string script payload on extract-js-data', async () => {
    const response = await request(app)
      .post('/api/converter/extract-js-data')
      .send({ jsCode: { not: 'a string' } });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
  });

  it('rejects an oversized job id before ownership lookup', async () => {
    const response = await request(app).get(`/api/jobs/status/${'a'.repeat(201)}`);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('MISSING_JOB_ID');
  });

  it('rejects a too-short session id on account revocation', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const response = await agent.delete('/api/account/sessions/short');
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_SESSION_ID');
  });

  it('rejects a too-short admin user id', async () => {
    const agent = request.agent(app);
    await loginMockAdmin(agent);

    const response = await agent.get('/api/admin/users/x');
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
  });

  it('rejects an oversized stored filename without disclosing existence', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const response = await agent.get(`/api/files/download/${'a'.repeat(256)}`);
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('FILE_NOT_FOUND');
  });
});
