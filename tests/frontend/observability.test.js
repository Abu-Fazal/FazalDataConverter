import { describe, it, expect } from 'vitest';
import { initSentry } from '@/app/observability.js';

describe('frontend Sentry wiring', () => {
  it('does not initialise outside the browser (prerender/tests)', () => {
    expect(initSentry('https://abc123@o1.ingest.sentry.io/42')).toBe(false);
  });
});
