let initialized = false;

/**
 * Browser error reporting for the client bundle. Disabled without
 * VITE_SENTRY_DSN (local development, tests) and during prerender/SSR.
 *
 * The SDK is imported dynamically so the initial bundle stays within its
 * 320 kB gzip budget; the Sentry chunk is only fetched when a DSN is set.
 */
export function initSentry(dsn = import.meta.env.VITE_SENTRY_DSN) {
  if (initialized || typeof window === 'undefined' || !dsn) return false;
  initialized = true;

  import('@sentry/react')
    .then(({ init, globalHandlersIntegration, browserApiErrorsIntegration }) => {
      init({
        dsn,
        environment: import.meta.env.MODE,
        release: import.meta.env.VITE_SENTRY_RELEASE || undefined,
        sendDefaultPii: false,
        tracesSampleRate: 0,
        integrations: [globalHandlersIntegration(), browserApiErrorsIntegration()],
      });
    })
    .catch(() => {
      // Reporting is best-effort; never break the app if the chunk fails.
    });

  return true;
}
