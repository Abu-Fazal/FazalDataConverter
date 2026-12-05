import { defineConfig, devices } from '@playwright/test';

// Dedicated ports so E2E never reuses (or collides with) the developer's
// running Vite/backend on 5173/5000, and always boots with mock auth.
const FRONTEND_PORT = 5180;
const BACKEND_PORT = 5050;

// Non-production backend + mock Google/admin credentials + no Mongo/R2 so the
// journeys are hermetic. Empty strings win over dotenv (which never overrides
// an existing process env key) and validate as "unset".
const backendEnv = {
  NODE_ENV: 'development',
  PORT: String(BACKEND_PORT),
  FRONTEND_URL: `http://localhost:${FRONTEND_PORT}`,
  CORS_ORIGIN: `http://localhost:${FRONTEND_PORT}`,
  MONGODB_URI: '',
  SESSION_SECRET: 'fazal-e2e-session-secret-32-characters-min',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_CLIENT_SECRET: '',
  GOOGLE_CALLBACK_URL: '',
  ADMIN_EMAIL: '',
  ADMIN_PASSWORD_HASH: '',
  R2_ACCOUNT_ID: '',
  R2_ACCESS_KEY_ID: '',
  R2_SECRET_ACCESS_KEY: '',
  R2_BUCKET_NAME: '',
  R2_PUBLIC_DOMAIN: '',
  EMAIL_PROVIDER: 'log',
  TEMP_STORAGE_PATH: 'tests/.tmp-storage/e2e',
};

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // The backend keeps in-memory job/admin stores, so journeys run serially.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Reduced motion keeps Lenis/animations out of the way of assertions.
    reducedMotion: 'reduce',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node backend/src/server.js',
      url: `http://localhost:${BACKEND_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: backendEnv,
    },
    {
      command: `npm run dev --workspace=frontend -- --port ${FRONTEND_PORT} --strictPort`,
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_API_URL: `http://localhost:${BACKEND_PORT}/api`,
        // Empty client id forces the frontend dev mock sign-in path.
        VITE_GOOGLE_CLIENT_ID: '',
      },
    },
  ],
});
