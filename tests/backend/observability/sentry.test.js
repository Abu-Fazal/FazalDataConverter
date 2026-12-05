import { describe, it, expect } from 'vitest';
import {
  initSentry,
  isSentryEnabled,
  captureException,
} from '../../../backend/src/core/observability/sentry.js';
import { validateEnvironment } from '../../../backend/src/core/config/environment.validation.js';

describe('backend Sentry wiring', () => {
  it('stays a no-op without a DSN', () => {
    expect(initSentry('')).toBe(false);
    expect(isSentryEnabled()).toBe(false);
    expect(() => captureException(new Error('ignored'))).not.toThrow();
  });

  it('accepts an optional valid DSN in the env contract', () => {
    const { env, issues } = validateEnvironment({
      NODE_ENV: 'test',
      SENTRY_DSN: 'https://abc123@o1.ingest.sentry.io/42',
    });

    expect(issues).toEqual([]);
    expect(env.SENTRY_DSN).toBe('https://abc123@o1.ingest.sentry.io/42');
  });

  it('reports a malformed DSN as a validation issue', () => {
    const { issues } = validateEnvironment({
      NODE_ENV: 'test',
      SENTRY_DSN: 'not-a-url',
    });

    expect(issues.some((issue) => issue.key === 'SENTRY_DSN')).toBe(true);
  });
});
