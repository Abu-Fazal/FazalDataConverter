import * as Sentry from '@sentry/node';
import { config } from '../config/backend.config.js';

let initialized = false;

/**
 * Initialises backend error reporting when SENTRY_DSN is configured.
 * Without a DSN this is a no-op, so local development, tests and CI never
 * send events. Traces are disabled (errors only) to stay inside the free tier.
 */
export function initSentry(dsn = process.env.SENTRY_DSN) {
  if (initialized || !dsn) return false;

  Sentry.init({
    dsn,
    environment: config.env,
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
  });
  initialized = true;
  return true;
}

export function isSentryEnabled() {
  return initialized;
}

/** Captures a server error; the central handler calls this for 5xx only. */
export function captureException(error, context) {
  if (!initialized) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
