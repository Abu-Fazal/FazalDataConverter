import request from 'supertest';
import { loadApp } from '../../helpers/api.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

describe('Google OAuth redirect flow', () => {
  it('redirects to the sign-in page when Google is not configured', async () => {
    const response = await request(app).get('/api/auth/google');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('http://localhost:5173/login?auth_error=not_configured');
  });

  it('rejects callbacks without a matching state', async () => {
    const response = await request(app).get('/api/auth/google/callback?code=abc&state=forged');

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain('auth_error=invalid_state');
  });

  it('handles a cancelled consent screen', async () => {
    const response = await request(app).get('/api/auth/google/callback?error=access_denied');

    expect(response.status).toBe(302);
    expect(response.headers.location).toContain('auth_error=access_denied');
  });

  it('starts the Google consent redirect when credentials are configured', async () => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

    try {
      const agent = request.agent(app);
      const response = await agent.get('/api/auth/google?returnTo=/history');

      expect(response.status).toBe(302);

      const url = new URL(response.headers.location);
      expect(url.hostname).toBe('accounts.google.com');
      expect(url.searchParams.get('client_id')).toBe('test-client-id.apps.googleusercontent.com');
      expect(url.searchParams.get('redirect_uri')).toContain('/api/auth/google/callback');
      expect(url.searchParams.get('state')).toBeTruthy();
    } finally {
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
    }
  });
});