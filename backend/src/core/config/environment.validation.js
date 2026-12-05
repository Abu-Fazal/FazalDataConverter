import { z } from 'zod';

/**
 * Central environment contract (TRD §10.1).
 * Parsing never throws so development and tests keep running with defaults.
 * `assertEnvironment()` is called from the real entry points (server.js and
 * api/index.js) and refuses to boot a production deployment that is missing
 * required secrets or still carrying placeholder values.
 */

const PLACEHOLDER_PATTERN = /(your_|replace_with|changeme|<username>)/i;

const optionalString = (schema) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional()
  );

export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  MAX_FILE_SIZE_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .max(52_428_800, 'must not exceed the 50 MB product cap')
    .default(52_428_800),
  JOB_TIMEOUT_SECONDS: z.coerce.number().int().positive().max(3600).default(60),
  TEMP_STORAGE_PATH: optionalString(z.string().min(1)),
  VERCEL: optionalString(z.string()),
  CSRF_PROTECTION: optionalString(z.enum(['on', 'off'])),
  RATE_LIMIT: optionalString(z.enum(['on', 'off'])),
  MONGODB_URI: optionalString(
    z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://')
  ),
  SESSION_SECRET: optionalString(z.string().min(32, 'must be at least 32 characters')),
  SENTRY_DSN: optionalString(z.string().url()),
  GOOGLE_CLIENT_ID: optionalString(z.string().min(1)),
  GOOGLE_CLIENT_SECRET: optionalString(z.string().min(1)),
  GOOGLE_CALLBACK_URL: optionalString(z.string().url()),
  ADMIN_EMAIL: optionalString(z.string().email()),
  ADMIN_PASSWORD_HASH: optionalString(
    z.string().regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/, 'must be a bcrypt hash')
  ),
  EMAIL_PROVIDER: optionalString(z.enum(['resend', 'sendgrid', 'log'])),
  EMAIL_API_KEY: optionalString(z.string().min(1)),
  EMAIL_FROM: optionalString(z.string().min(3)),
  R2_ACCOUNT_ID: optionalString(z.string().min(1)),
  R2_ACCESS_KEY_ID: optionalString(z.string().min(1)),
  R2_SECRET_ACCESS_KEY: optionalString(z.string().min(1)),
  R2_BUCKET_NAME: optionalString(z.string().min(1)),
  R2_PUBLIC_DOMAIN: optionalString(z.string().url()),
});

export const PRODUCTION_REQUIRED_KEYS = Object.freeze([
  'MONGODB_URI',
  'SESSION_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_CALLBACK_URL',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD_HASH',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_PUBLIC_DOMAIN',
]);

const FALLBACKS = Object.freeze({
  NODE_ENV: 'development',
  PORT: 5000,
  FRONTEND_URL: 'http://localhost:5173',
  CORS_ORIGIN: 'http://localhost:5173',
  MAX_FILE_SIZE_BYTES: 52_428_800,
  JOB_TIMEOUT_SECONDS: 60,
});

function toIssue(key, message) {
  return { key, message };
}

// When one field fails validation the whole object parse fails. Recover the
// remaining valid fields so a bad PORT in development does not blank out a
// working MONGODB_URI or Google client id.
function buildFallbackEnv(raw, nodeEnv) {
  const fallback = { ...FALLBACKS, NODE_ENV: nodeEnv };
  for (const [key, field] of Object.entries(environmentSchema.shape)) {
    if (key === 'NODE_ENV') continue;
    const result = field.safeParse(raw?.[key]);
    if (result.success && result.data !== undefined) {
      fallback[key] = result.data;
    }
  }
  return fallback;
}

/**
 * Parses and validates raw environment variables.
 * Returns the parsed values plus a non-throwing issue list. Production-only
 * requirements are only added when NODE_ENV resolves to "production", so the
 * development and test suites boot without real secrets.
 */
export function validateEnvironment(raw = process.env) {
  const readRaw = (key) => {
    const value = raw?.[key];
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  };

  const rawNodeEnv = readRaw('NODE_ENV');
  const nodeEnv = ['development', 'test', 'production'].includes(rawNodeEnv)
    ? rawNodeEnv
    : 'development';
  const isProduction = nodeEnv === 'production';

  const parsed = environmentSchema.safeParse(raw);
  const issues = [];
  let env;

  if (parsed.success) {
    env = parsed.data;
  } else {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'ENV';
      issues.push(toIssue(key, issue.message));
    }
    env = buildFallbackEnv(raw, nodeEnv);
  }

  // Required-key checks read the raw values so one malformed field does not
  // mask the others as "missing" in the boot error.
  for (const key of PRODUCTION_REQUIRED_KEYS) {
    const value = readRaw(key);
    if (isProduction && value === undefined) {
      issues.push(toIssue(key, 'required in production but not set'));
    } else if (typeof value === 'string' && PLACEHOLDER_PATTERN.test(value)) {
      issues.push(toIssue(key, 'contains a placeholder value'));
    }
  }

  return { env, issues, isProduction };
}

export class EnvironmentValidationError extends Error {
  constructor(issues) {
    const lines = issues.map((issue) => `  - ${issue.key}: ${issue.message}`).join('\n');
    super(
      `Invalid production environment configuration:\n${lines}\n` +
        'Set these in the deployment environment (see .env.example). Refusing to start.'
    );
    this.name = 'EnvironmentValidationError';
    this.issues = issues;
  }
}

/** Throws only for production, where a partial configuration is unsafe. */
export function assertEnvironment({ env, issues, isProduction = env === 'production' }) {
  if (isProduction && issues.length > 0) {
    throw new EnvironmentValidationError(issues);
  }
}
