import request from 'supertest';
import bcrypt from 'bcrypt';

// Recovery runs the real (non-mock) admin path, so configure env before the
// backend modules load. Vitest isolates each test file.
const ADMIN_EMAIL = 'recovery-admin@fazaldataconverter.com';
const OLD_PASSWORD = 'old-admin-password-123';
const NEW_PASSWORD = 'new-admin-password-456';
const ADMIN_HASH = bcrypt.hashSync(OLD_PASSWORD, 4);

let app;
let emailService;
let recoveryRepository;

beforeAll(async () => {
  process.env.ADMIN_EMAIL = ADMIN_EMAIL;
  process.env.ADMIN_PASSWORD_HASH = ADMIN_HASH;
  process.env.EMAIL_PROVIDER = 'log';

  const { loadApp } = await import('../../helpers/api.js');
  app = await loadApp();
  emailService = await import('../../../backend/src/core/email/email.service.js');
  recoveryRepository = await import('../../../backend/src/modules/auth/admin-recovery.repository.js');
});

afterAll(() => {
  process.env.ADMIN_EMAIL = '';
  process.env.ADMIN_PASSWORD_HASH = '';
  delete process.env.EMAIL_PROVIDER;
});

describe('admin password recovery request', () => {
  it('answers generically and sends nothing for an unknown email', async () => {
    emailService.clearEmailOutbox();

    const response = await request(app)
      .post('/api/auth/admin/recovery')
      .send({ email: 'someone-else@example.com' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.expiresInMinutes).toBe(15);
    expect(emailService.getEmailOutbox()).toHaveLength(0);
  });

  it('rejects a malformed email', async () => {
    const response = await request(app).post('/api/auth/admin/recovery').send({ email: 'not-an-email' });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_REQUEST');
  });
});

describe('admin password reset', () => {
  it('emails a single-use link, updates the password, and revokes sessions', async () => {
    emailService.clearEmailOutbox();

    const signedIn = request.agent(app);
    const login = await signedIn
      .post('/api/auth/admin/login')
      .send({ email: ADMIN_EMAIL, password: OLD_PASSWORD });
    expect(login.status).toBe(200);

    const recovery = await request(app)
      .post('/api/auth/admin/recovery')
      .send({ email: ADMIN_EMAIL.toUpperCase() });
    expect(recovery.status).toBe(200);

    const messages = emailService.getEmailOutbox();
    expect(messages).toHaveLength(1);
    expect(messages[0].to).toBe(ADMIN_EMAIL);
    expect(messages[0].text).toContain('/admin/reset?token=');

    const token = messages[0].text.match(/token=([a-f0-9]{64})/i)?.[1];
    expect(token).toBeTruthy();

    const tooShort = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token, password: 'short' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error).toBe('INVALID_REQUEST');

    const reset = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);
    expect(reset.body.success).toBe(true);
    expect(reset.body.revokedSessions).toBeGreaterThanOrEqual(1);

    // The pre-reset admin session is signed out immediately.
    const staleSession = await signedIn.get('/api/admin/dashboard');
    expect(staleSession.status).toBe(401);

    // The token cannot be replayed.
    const replay = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token, password: NEW_PASSWORD });
    expect(replay.status).toBe(410);
    expect(replay.body.error).toBe('RECOVERY_TOKEN_USED');

    // Old credential is invalid; the new one works.
    const oldLogin = await request(app)
      .post('/api/auth/admin/login')
      .send({ email: ADMIN_EMAIL, password: OLD_PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/admin/login')
      .send({ email: ADMIN_EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.user.role).toBe('admin');
    expect(newLogin.body.user.email).toBe(ADMIN_EMAIL);
  });

  it('rejects unknown and malformed tokens', async () => {
    const unknown = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token: 'a'.repeat(64), password: NEW_PASSWORD });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error).toBe('INVALID_RECOVERY_TOKEN');

    const malformed = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token: 'short', password: NEW_PASSWORD });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error).toBe('INVALID_REQUEST');
  });

  it('rejects expired tokens', async () => {
    const { token } = await recoveryRepository.createRecoveryToken({
      email: ADMIN_EMAIL,
      ttlMs: -1000,
    });

    const response = await request(app)
      .post('/api/auth/admin/reset')
      .send({ token, password: NEW_PASSWORD });
    expect(response.status).toBe(410);
    expect(response.body.error).toBe('RECOVERY_TOKEN_EXPIRED');
  });
});
