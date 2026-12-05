import request from 'supertest';
import mongoose from 'mongoose';
import { loadApp, loginMockUser } from '../../helpers/api.js';

/**
 * P8.1 — real MongoDB integration suite.
 *
 * Gated on MONGODB_URI_TEST so the default `npm test` stays offline. CI runs a
 * disposable mongo:7 service; locally point it at a scratch database (never the
 * dev/prod one). Every run uses a unique run id and never deletes documents, so
 * reruns against the same test database are safe.
 */
const MONGO_TEST_URI = process.env.MONGODB_URI_TEST || '';
const runId = `p81-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

describe.skipIf(!MONGO_TEST_URI)('real MongoDB integration', () => {
  let app;
  let agent;
  let sessionUser;
  let repository;
  let userRepository;
  let historyJobId;

  beforeAll(async () => {
    await mongoose.connect(MONGO_TEST_URI, {
      serverSelectionTimeoutMS: 15000,
      socketTimeoutMS: 45000,
      autoIndex: true,
    });
    repository = await import('../../../backend/src/modules/history/conversion.repository.js');
    userRepository = await import('../../../backend/src/modules/auth/user.repository.js');
    app = await loadApp();

    agent = request.agent(app);
    sessionUser = await loginMockUser(agent);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('creates, reads and updates a user document against the real database', async () => {
    const email = `${runId}-user@integration.test`;
    const googleId = `${runId}-google`;

    const created = await userRepository.upsertGoogleUser({
      googleId,
      email,
      name: 'P8 Integration User',
      avatarUrl: 'https://example.test/avatar.png',
    });
    expect(String(created._id)).toMatch(/^[a-f0-9]{24}$/);
    expect(created.email).toBe(email);

    const found = await userRepository.findByEmail(email.toUpperCase());
    expect(String(found._id)).toBe(String(created._id));
    expect(userRepository.serializeUser(found)).toMatchObject({
      email,
      role: 'registered',
      status: 'active',
    });

    const refreshed = await userRepository.upsertGoogleUser({
      googleId,
      email,
      name: 'P8 Integration Renamed',
    });
    expect(String(refreshed._id)).toBe(String(created._id));
    expect(refreshed.name).toBe('P8 Integration Renamed');
    expect(await userRepository.findByGoogleId(googleId)).not.toBeNull();

    const suspended = await userRepository.updateStatus(created._id, 'suspended', {
      reason: 'p8 integration check',
    });
    expect(suspended.status).toBe('suspended');
    expect(suspended.suspendedReason).toBe('p8 integration check');

    const reactivated = await userRepository.updateStatus(created._id, 'active');
    expect(reactivated.status).toBe('active');
    expect(reactivated.suspendedAt).toBeNull();
  });

  it('persists the signed-in user and serves it through /api/auth/me', async () => {
    expect(mongoose.isValidObjectId(sessionUser.id)).toBe(true);

    const stored = await userRepository.findByEmail(sessionUser.email);
    expect(stored).not.toBeNull();
    expect(String(stored._id)).toBe(String(sessionUser.id));
    expect(stored.lastLoginAt).toBeInstanceOf(Date);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.authenticated).toBe(true);
    expect(me.body.user.id).toBe(String(stored._id));
  });

  it('writes conversion history to MongoDB and serves it from GET /api/jobs', async () => {
    historyJobId = `${runId}-job`;
    const fileName = `${runId}-history.xlsx`;

    const saved = await repository.saveConversion({
      id: historyJobId,
      userId: sessionUser.id,
      originalFileName: fileName,
      sourceFormat: 'xlsx',
      targetFormat: 'json',
      fileSizeBytes: 4096,
      status: 'completed',
      progress: 100,
      stage: 'Completed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      result: {
        filename: `${runId}-history.json`,
        sizeBytes: 2048,
        durationMs: 150,
        sheetCount: 1,
        rowCount: 2,
        cellCount: 4,
        verification: { verified: true, coveragePct: 100 },
        counts: { fatal: 0, recoverable: 0, warnings: 0 },
        diagnostics: [],
      },
      request: { direction: 'excel-json', mode: 'normal', idempotencyKey: `${runId}-idem` },
    });
    expect(saved).not.toBeNull();
    expect(saved.jobId).toBe(historyJobId);

    const stored = await repository.findRecordedByJobId(historyJobId);
    expect(String(stored.userId)).toBe(String(sessionUser.id));

    const listed = await repository.listRecordedEntries(sessionUser.id);
    const recorded = listed.find((entry) => entry.id === historyJobId);
    expect(recorded).toMatchObject({ originalFileName: fileName, status: 'completed' });
    expect(recorded.verification).toEqual({ verified: true, coveragePct: 100 });

    expect(await repository.countRecorded(sessionUser.id)).toBeGreaterThanOrEqual(1);
    const idempotent = await repository.findRecordedByIdempotencyKey(
      sessionUser.id,
      `${runId}-idem`,
    );
    expect(idempotent.jobId).toBe(historyJobId);

    const response = await agent.get('/api/jobs').query({ search: fileName });
    expect(response.status).toBe(200);
    const apiEntry = response.body.data.find((entry) => entry.id === historyJobId);
    expect(apiEntry).toMatchObject({ status: 'completed', originalFileName: fileName });
    expect(apiEntry.verification).toEqual({ verified: true, coveragePct: 100 });
  });

  it('applies delete flags and terminal-state guards on the stored record', async () => {
    const marked = await repository.markOutputDeleted(historyJobId);
    expect(marked.outputDeletedAt).toBeInstanceOf(Date);

    const cancelled = await repository.markRecordedCancelled(historyJobId, sessionUser.id);
    expect(cancelled).toBeNull();

    const pendingId = `${runId}-pending`;
    await repository.saveConversion({
      id: pendingId,
      userId: sessionUser.id,
      originalFileName: `${runId}-pending.xlsx`,
      sourceFormat: 'xlsx',
      targetFormat: 'json',
      fileSizeBytes: 1024,
      status: 'pending',
      progress: 0,
      stage: 'Queued',
      request: { direction: 'excel-json', mode: 'normal' },
    });

    const transitioned = await repository.markRecordedCancelled(pendingId, sessionUser.id);
    expect(transitioned).toMatchObject({ status: 'cancelled', stage: 'Cancelled by user' });
    expect(transitioned.finishedAt).toBeInstanceOf(Date);
  });
});
