import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { assertEnvironment, validateEnvironment } from './environment.validation.js';

// backend/.env (workspace cwd) wins; the repo-root .env fills any missing keys.
dotenv.config();
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
dotenv.config({ path: path.join(repoRoot, '.env') });

const { env, issues, isProduction } = validateEnvironment(process.env);
const isTest = env.NODE_ENV === 'test';

// CSRF is always on in production; development defaults on (frontend sends the
// token), tests default off so existing API suites stay token-free and enable
// it explicitly in the dedicated CSRF tests.
const csrfProtection =
  isProduction || env.CSRF_PROTECTION === 'on'
    ? true
    : env.CSRF_PROTECTION === 'off'
      ? false
      : !isTest;

// Production always rate-limits; tests skip it unless explicitly enabled so
// the suite can exercise the app without tripping the in-memory store.
const rateLimitEnabled =
  isProduction || env.RATE_LIMIT === 'on'
    ? true
    : env.RATE_LIMIT === 'off'
      ? false
      : !isTest;

const config = {
  env: env.NODE_ENV,
  isProduction,
  isTest,
  csrfProtection,
  rateLimitEnabled,
  isServerless: Boolean(env.VERCEL),
  port: env.PORT,
  frontendUrl: env.FRONTEND_URL,
  corsOrigin: env.CORS_ORIGIN,
  maxFileSizeBytes: env.MAX_FILE_SIZE_BYTES,
  jobTimeoutSeconds: env.JOB_TIMEOUT_SECONDS,
  tempStoragePath:
    env.TEMP_STORAGE_PATH ||
    (env.VERCEL ? '/tmp/fazal-storage' : './backend/storage/temp'),
  mongoUri: env.MONGODB_URI || null,
  sessionSecret:
    env.SESSION_SECRET || 'fallback_development_session_secret_32_chars_long',
  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    clientSecret: env.GOOGLE_CLIENT_SECRET || '',
    callbackUrl: env.GOOGLE_CALLBACK_URL || '',
  },
  admin: {
    email: env.ADMIN_EMAIL || '',
    passwordHash: env.ADMIN_PASSWORD_HASH || '',
  },
  r2: {
    accountId: env.R2_ACCOUNT_ID || '',
    accessKeyId: env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: env.R2_SECRET_ACCESS_KEY || '',
    bucketName: env.R2_BUCKET_NAME || 'fazaldataconverter-storage',
    publicDomain: env.R2_PUBLIC_DOMAIN || 'https://storage.fazaldataconverter.com',
  },
  issues,
};

Object.freeze(config);

/** Call from the real entry points before serving traffic. */
export function assertBootEnvironment() {
  assertEnvironment({ env: config.env, issues: config.issues });
}

export { config };
