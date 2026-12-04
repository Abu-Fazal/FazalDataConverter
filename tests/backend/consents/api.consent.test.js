import request from 'supertest';
import { loadApp, upload } from '../../helpers/api.js';
import { xlsxBuffer } from '../../helpers/fixtures.js';
import { CURRENT_CONSENT_VERSION } from '../../../backend/src/modules/consents/consent.constants.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

describe('consent API', () => {
  it('reports the current policy as required for a fresh guest session', async () => {
    const agent = request.agent(app);
    const response = await agent.get('/api/consents/current');

    expect(response.status).toBe(200);
    expect(response.body.data.currentVersion).toBe(CURRENT_CONSENT_VERSION);
    expect(response.body.data.accepted).toBe(false);
    expect(response.body.data.required).toBe(true);
  });

  it('records an acceptance and reflects it in status and history', async () => {
    const agent = request.agent(app);

    const accepted = await agent.post('/api/consents/accept').send({ version: CURRENT_CONSENT_VERSION });
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.accepted).toBe(true);
    expect(accepted.body.data.acceptedVersion).toBe(CURRENT_CONSENT_VERSION);
    expect(accepted.body.data.acceptedAt).toBeTruthy();

    const status = await agent.get('/api/consents/current');
    expect(status.body.data.accepted).toBe(true);
    expect(status.body.data.required).toBe(false);

    const history = await agent.get('/api/consents/history');
    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].consentVersion).toBe(CURRENT_CONSENT_VERSION);
  });

  it('does not duplicate the record when the same version is accepted twice', async () => {
    const agent = request.agent(app);

    await agent.post('/api/consents/accept').send({ version: CURRENT_CONSENT_VERSION });
    const second = await agent.post('/api/consents/accept').send({ version: CURRENT_CONSENT_VERSION });
    expect(second.status).toBe(201);

    const history = await agent.get('/api/consents/history');
    expect(history.body.data).toHaveLength(1);
  });

  it('rejects an outdated policy version', async () => {
    const agent = request.agent(app);
    const response = await agent.post('/api/consents/accept').send({ version: '0.9' });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe('CONSENT_VERSION_MISMATCH');
    expect(response.body.currentVersion).toBe(CURRENT_CONSENT_VERSION);
  });

  it('rejects a malformed acceptance payload', async () => {
    const agent = request.agent(app);
    const response = await agent.post('/api/consents/accept').send({ version: 42 });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_CONSENT_VERSION');
  });

  it('keeps consent history scoped to the requesting session', async () => {
    const first = request.agent(app);
    const second = request.agent(app);

    await first.post('/api/consents/accept').send({ version: CURRENT_CONSENT_VERSION });

    const firstHistory = await first.get('/api/consents/history');
    const secondHistory = await second.get('/api/consents/history');
    expect(firstHistory.body.data).toHaveLength(1);
    expect(secondHistory.body.data).toHaveLength(0);
  });
});

describe('conversion consent gate (PRD §9.1)', () => {
  it('blocks a job when the submitted policy version is outdated', async () => {
    const agent = request.agent(app);
    const uploaded = await upload(agent, await xlsxBuffer(), 'consent-gate.xlsx');
    expect(uploaded.status).toBe(200);

    const job = await agent.post('/api/converter/jobs').send({
      tempId: uploaded.body.file.tempId,
      originalName: 'consent-gate.xlsx',
      direction: 'excel-json',
      consentAccepted: true,
      consentVersion: '0.9',
    });

    expect(job.status).toBe(409);
    expect(job.body.error).toBe('CONSENT_REQUIRED');
    expect(job.body.currentVersion).toBe(CURRENT_CONSENT_VERSION);
  });

  it('persists consent when a job starts with the current version', async () => {
    const agent = request.agent(app);
    const uploaded = await upload(agent, await xlsxBuffer(), 'consent-record.xlsx');
    expect(uploaded.status).toBe(200);

    const job = await agent.post('/api/converter/jobs').send({
      tempId: uploaded.body.file.tempId,
      originalName: 'consent-record.xlsx',
      direction: 'excel-json',
      consentAccepted: true,
      consentVersion: CURRENT_CONSENT_VERSION,
    });
    expect(job.status).toBe(202);

    const history = await agent.get('/api/consents/history');
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].consentVersion).toBe(CURRENT_CONSENT_VERSION);
    expect(history.body.data[0].acceptedAt).toBeTruthy();
  });
});
