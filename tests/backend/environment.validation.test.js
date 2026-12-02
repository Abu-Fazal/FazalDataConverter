import { describe, expect, it } from 'vitest';
import {
  EnvironmentValidationError,
  PRODUCTION_REQUIRED_KEYS,
  assertEnvironment,
  validateEnvironment,
} from '../../backend/src/core/config/environment.validation.js';

const VALID_PRODUCTION_ENV = {
  NODE_ENV: 'production',
  PORT: '5000',
  FRONTEND_URL: 'https://fazaldataconverter.com',
  CORS_ORIGIN: 'https://fazaldataconverter.com,https://fazaldataconverter.vercel.app',
  MAX_FILE_SIZE_BYTES: '52428800',
  JOB_TIMEOUT_SECONDS: '60',
  MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/fazaldataconverter',
  SESSION_SECRET: 'a'.repeat(64),
  GOOGLE_CLIENT_ID: '1234567890.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'google-client-secret-value',
  GOOGLE_CALLBACK_URL: 'https://fazaldataconverter.com/api/auth/google/callback',
  ADMIN_EMAIL: 'admin@fazaldataconverter.com',
  ADMIN_PASSWORD_HASH: `$2b$12$${'a'.repeat(53)}`,
  R2_ACCOUNT_ID: 'account-id',
  R2_ACCESS_KEY_ID: 'access-key-id',
  R2_SECRET_ACCESS_KEY: 'secret-access-key',
  R2_BUCKET_NAME: 'fazaldataconverter-storage',
  R2_PUBLIC_DOMAIN: 'https://storage.fazaldataconverter.com',
};

const issuesFor = (result, key) => result.issues.filter((issue) => issue.key === key);

describe('environment contract — development and test', () => {
  it('applies defaults when nothing is configured', () => {
    const result = validateEnvironment({});

    expect(result.isProduction).toBe(false);
    expect(result.issues).toEqual([]);
    expect(result.env.PORT).toBe(5000);
    expect(result.env.FRONTEND_URL).toBe('http://localhost:5173');
    expect(result.env.MAX_FILE_SIZE_BYTES).toBe(52428800);
  });

  it('treats empty strings as unset so test suites boot offline', () => {
    const result = validateEnvironment({
      NODE_ENV: 'test',
      MONGODB_URI: '',
      SESSION_SECRET: '',
      GOOGLE_CLIENT_ID: '',
      ADMIN_EMAIL: '',
      ADMIN_PASSWORD_HASH: '',
    });

    expect(result.issues).toEqual([]);
    expect(result.env.MONGODB_URI).toBeUndefined();
  });

  it('reports but does not block placeholder or malformed values outside production', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      SESSION_SECRET: 'your_secret_value_that_is_long_enough_for_validation',
      ADMIN_PASSWORD_HASH: 'plain-text-password',
    });

    expect(result.issues.length).toBeGreaterThanOrEqual(2);
    expect(() => assertEnvironment(result)).not.toThrow();
  });

  it('rejects a file-size cap above the 50 MB product limit', () => {
    const result = validateEnvironment({
      NODE_ENV: 'test',
      MAX_FILE_SIZE_BYTES: '60000000',
    });

    expect(issuesFor(result, 'MAX_FILE_SIZE_BYTES')).toHaveLength(1);
  });
});

describe('environment contract — production', () => {
  it('accepts a complete configuration', () => {
    const result = validateEnvironment(VALID_PRODUCTION_ENV);

    expect(result.isProduction).toBe(true);
    expect(result.issues).toEqual([]);
    expect(() => assertEnvironment(result)).not.toThrow();
    expect(result.env.CORS_ORIGIN.split(',')).toHaveLength(2);
  });

  it('lists every missing required key and refuses to boot', () => {
    const result = validateEnvironment({ NODE_ENV: 'production' });

    for (const key of PRODUCTION_REQUIRED_KEYS) {
      expect(issuesFor(result, key), key).toHaveLength(1);
    }

    let error;
    try {
      assertEnvironment(result);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(EnvironmentValidationError);
    expect(error.name).toBe('EnvironmentValidationError');
    expect(error.message).toContain('MONGODB_URI');
    expect(error.message).toContain('Refusing to start');
  });

  it('treats placeholder secrets as missing and never echoes their values', () => {
    const result = validateEnvironment({
      ...VALID_PRODUCTION_ENV,
      SESSION_SECRET: 'your_session_secret_value_that_is_long_enough_to_pass',
    });

    expect(issuesFor(result, 'SESSION_SECRET')).toHaveLength(1);
    expect(issuesFor(result, 'SESSION_SECRET')[0].message).toMatch(/placeholder/);

    expect(() => assertEnvironment(result)).toThrow(EnvironmentValidationError);
    try {
      assertEnvironment(result);
    } catch (error) {
      expect(error.message).not.toContain('your_session_secret_value');
    }
  });

  it('rejects a plain-text admin password hash', () => {
    const result = validateEnvironment({
      ...VALID_PRODUCTION_ENV,
      ADMIN_PASSWORD_HASH: 'my-admin-password',
    });

    expect(issuesFor(result, 'ADMIN_PASSWORD_HASH')).toHaveLength(1);
    expect(() => assertEnvironment(result)).toThrow(EnvironmentValidationError);
  });

  it('keeps valid fields when another field is invalid', () => {
    const result = validateEnvironment({
      ...VALID_PRODUCTION_ENV,
      PORT: 'not-a-port',
    });

    expect(issuesFor(result, 'PORT')).toHaveLength(1);
    expect(result.env.MONGODB_URI).toBe(VALID_PRODUCTION_ENV.MONGODB_URI);
    expect(result.env.ADMIN_EMAIL).toBe(VALID_PRODUCTION_ENV.ADMIN_EMAIL);
  });
});
