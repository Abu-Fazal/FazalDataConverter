import request from 'supertest';
import path from 'node:path';
import { loadApp, loginMockUser, loginMockAdmin, upload } from '../../helpers/api.js';
import { xlsxBuffer, jsonBuffer } from '../../helpers/fixtures.js';
import { config } from '../../../backend/src/core/config/backend.config.js';
import { fileVault } from '../../../backend/src/modules/storage/storage.service.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

async function createGuestJob(agent, { buffer, name = 'access.xlsx', direction = 'excel-json' } = {}) {
  const uploaded = await upload(agent, buffer || (await xlsxBuffer()), name);
  expect(uploaded.status).toBe(200);

  const job = await agent.post('/api/converter/jobs').send({
    tempId: uploaded.body.file.tempId,
    originalName: name,
    direction,
    consentAccepted: true,
  });

  return { uploaded, job };
}

describe('stored file downloads', () => {
  it('requires authentication for the files route', async () => {
    const response = await request(app).get('/api/files/download/report.json');

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHORIZED');
  });

  it('does not disclose files belonging to other users', async () => {
    const agent = request.agent(app);
    await loginMockUser(agent);

    const response = await agent.get('/api/files/download/someone-elses-output.json');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('FILE_NOT_FOUND');
  });

  it('serves a vault file to its owner', async () => {
    const agent = request.agent(app);
    const user = await loginMockUser(agent);
    const uploaded = await upload(agent, await xlsxBuffer(), 'owner-report.xlsx');
    expect(uploaded.status).toBe(200);

    const storedPath = path.join(path.resolve(config.tempStoragePath), uploaded.body.file.tempId);
    fileVault.register({
      filePath: storedPath,
      ownerId: user.id,
      kind: 'original',
      fileName: 'owner-report.xlsx',
    });

    try {
      const response = await agent.get(`/api/files/download/${uploaded.body.file.tempId}`);
      expect(response.status).toBe(200);
      expect(response.headers['content-disposition']).toMatch(/attachment; filename="owner-report.xlsx"/);
    } finally {
      fileVault.forget(storedPath);
    }
  });

  it('blocks administrators from file contents', async () => {
    const admin = request.agent(app);
    await loginMockAdmin(admin);

    const response = await admin.get('/api/files/download/report.json');

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('ADMIN_METADATA_ONLY');
  });
});

describe('job content ownership', () => {
  it('blocks administrators from job download and original routes but keeps metadata', async () => {
    const guest = request.agent(app);
    const { job } = await createGuestJob(guest);
    expect(job.status).toBe(202);

    const admin = request.agent(app);
    await loginMockAdmin(admin);

    const metadata = await admin.get(`/api/jobs/status/${job.body.jobId}`);
    expect(metadata.status).toBe(200);

    const download = await admin.get(`/api/jobs/download/${job.body.jobId}`);
    expect(download.status).toBe(403);
    expect(download.body.error).toBe('ADMIN_METADATA_ONLY');

    const original = await admin.get(`/api/jobs/original/${job.body.jobId}`);
    expect(original.status).toBe(403);
    expect(original.body.error).toBe('ADMIN_METADATA_ONLY');
  });

  it('binds guest jobs to the creating session', async () => {
    const owner = request.agent(app);
    const { job } = await createGuestJob(owner);
    expect(job.status).toBe(202);

    const stranger = request.agent(app);
    const status = await stranger.get(`/api/jobs/status/${job.body.jobId}`);
    expect(status.status).toBe(403);

    const download = await stranger.get(`/api/jobs/download/${job.body.jobId}`);
    expect(download.status).toBe(403);

    const ownStatus = await owner.get(`/api/jobs/status/${job.body.jobId}`);
    expect(ownStatus.status).toBe(200);
  });

  it('rejects conversions that reuse another session’s upload', async () => {
    const owner = request.agent(app);
    const uploaded = await upload(owner, await xlsxBuffer(), 'foreign.xlsx');
    expect(uploaded.status).toBe(200);

    const stranger = request.agent(app);
    const tempId = uploaded.body.file.tempId;

    const job = await stranger.post('/api/converter/jobs').send({
      tempId,
      originalName: 'foreign.xlsx',
      direction: 'excel-json',
      consentAccepted: true,
    });
    expect(job.status).toBe(403);
    expect(job.body.error).toBe('UPLOAD_FORBIDDEN');

    const inspect = await stranger
      .post('/api/converter/inspect')
      .send({ tempId, originalName: 'foreign.xlsx' });
    expect(inspect.status).toBe(403);

    const legacy = await stranger
      .post('/api/converter/excel-to-json')
      .send({ tempId, originalName: 'foreign.xlsx' });
    expect(legacy.status).toBe(403);

    const bson = await stranger.post('/api/converter/excel-to-bson').send({ tempId });
    expect(bson.status).toBe(403);
  });

  it('rejects legacy JSON→Excel and JS extraction for another session’s upload', async () => {
    const owner = request.agent(app);
    const jsonUpload = await upload(owner, jsonBuffer(), 'records.json');
    const jsUpload = await upload(owner, Buffer.from('const data = [{ name: "Alpha" }];'), 'data.js');
    expect(jsonUpload.status).toBe(200);
    expect(jsUpload.status).toBe(200);

    const stranger = request.agent(app);

    const jsonToExcel = await stranger
      .post('/api/converter/json-to-excel')
      .send({ tempId: jsonUpload.body.file.tempId });
    expect(jsonToExcel.status).toBe(403);

    const extract = await stranger
      .post('/api/converter/extract-js-data')
      .send({ tempId: jsUpload.body.file.tempId });
    expect(extract.status).toBe(403);

    const ownerExtract = await owner
      .post('/api/converter/extract-js-data')
      .send({ tempId: jsUpload.body.file.tempId });
    expect(ownerExtract.status).toBe(200);
  });
});
