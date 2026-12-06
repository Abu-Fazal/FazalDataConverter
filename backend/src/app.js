import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './core/config/backend.config.js';
import { createSessionMiddleware, attachRequestId, attachResponseMetadata } from './core/middleware/request.middleware.js';
import { handleError } from './core/errors/error-handler.middleware.js';
import { sendError } from './core/utils/response.utils.js';
import { identifyUser } from './core/middleware/authentication.middleware.js';
import { createCsrfProtection } from './core/middleware/csrf.middleware.js';
import { rateLimiters } from './core/middleware/rate-limit.middleware.js';
import { enforceMaintenance } from './modules/admin/admin.middleware.js';
import { enforceAccountStatus } from './core/middleware/account-status.middleware.js';
import { adminStore } from './modules/admin/adminStore.js';
import { getSystemStatus } from './modules/admin/admin.service.js';
import { initSentry } from './core/observability/sentry.js';
import { runHealthChecks } from './core/observability/health-check.service.js';
import swaggerUi from 'swagger-ui-express';
import { openApiSpec } from './core/docs/openapi.js';
import authRoutes from './modules/auth/auth.routes.js';
import converterRoutes from './modules/converter/converter.routes.js';
import filesRoutes from './modules/storage/storage.routes.js';
import jobsRoutes from './modules/converter/jobs.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import accountRoutes from './modules/account/account.routes.js';
import consentRoutes from './modules/consents/consent.routes.js';
import reportRoutes from './modules/reports/report.routes.js';

const app = express();

// Error reporting must be initialised before any request can fail. No DSN
// (development, tests) keeps this a no-op.
initSentry();

// Vercel terminates TLS at its edge; trust the proxy so secure cookies and
// client IPs are handled correctly in production.
app.set('trust proxy', 1);

// Attach an id to every request so logs and error envelopes can be correlated.
app.use(attachRequestId);
app.use(attachResponseMetadata);

// Security Headers (TRD §2 & §3.3)
app.use(helmet());

// CORS configuration (Data Isolation). Supports a comma-separated origin list
// so production and Vercel preview domains can coexist.
const allowedOrigins = config.corsOrigin
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      const originError = new Error('Origin is not allowed by CORS');
      originError.status = 403;
      originError.code = 'CORS_REJECTED';
      callback(originError);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-CSRF-Token',
      'Idempotency-Key',
    ],
  })
);

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Session Middleware (Connect-Mongo & Cookies)
app.use(createSessionMiddleware());

// Attach authenticated user identity (req.userId, req.userRole, req.isAuthenticated)
// to every request for downstream ownership validation (Chunk 4.3)
app.use(identifyUser);

// CSRF protection for state-changing requests (TRD §10.5): Origin/Referer
// allow-list plus a session-issued double-submit token.
app.use(
  createCsrfProtection({
    allowedOrigins,
    enabled: config.csrfProtection,
  })
);

// Health Check API (TRD §3.1, §13.8). Verifies runtime dependencies so a load
// balancer or post-deploy smoke test fails fast. Mounted before the rate
// limiter so probes are never throttled.
app.get('/api/health', async (req, res) => {
  let health;
  try {
    health = await runHealthChecks();
  } catch (error) {
    health = {
      status: 'unhealthy',
      checks: {
        database: { status: 'down', detail: error.message },
        storage: { status: 'down', detail: error.message },
      },
    };
  }

  const isHealthy = health.status === 'ok';
  res.status(isHealthy ? 200 : 503).json({
    status: health.status,
    service: 'FazalDataConverter Backend API',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    checks: health.checks,
    limits: {
      maxFileSize: `${adminStore.getSettings().maxFileSizeMb} MB`,
      dataOnlyMode: true,
    },
  });
});

// OpenAPI description + Swagger UI (P9.5). Read-only and mounted before the
// rate limiter so loading the UI assets is never throttled. Helmet's CSP is
// removed for this static bundle only because Swagger UI ships inline bootstrap
// code; the rest of the API keeps the strict default policy.
app.get('/api/openapi.json', (req, res) => {
  res.type('application/json').send(JSON.stringify(openApiSpec));
});

app.use(
  '/api/docs',
  (req, res, next) => {
    res.removeHeader('Content-Security-Policy');
    next();
  },
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, { customSiteTitle: 'FazalDataConverter API' }),
);

// General API rate limit (TRD §10.11, §12.5). Mounted after identifyUser so the
// limiter can key authenticated traffic per account instead of shared IPs.
app.use('/api', rateLimiters.general);

// Public service status used by the maintenance banner (PRD §3.7).
app.get('/api/system/status', async (req, res) => {
  const system = await getSystemStatus();
  res.status(200).json({
    success: true,
    data: {
      status: system.status,
      maintenanceMode: system.maintenanceMode,
      maintenanceMessage: system.maintenanceMessage,
      maxFileSizeMb: system.maxFileSizeMb,
      serverTime: system.serverTime,
    },
  });
});

// Feature Routes
app.use('/api/auth', authRoutes);
app.use('/api/converter', enforceMaintenance, enforceAccountStatus, converterRoutes);
app.use('/api/files', enforceMaintenance, enforceAccountStatus, filesRoutes);
app.use('/api/jobs', enforceMaintenance, enforceAccountStatus, jobsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/account', enforceMaintenance, enforceAccountStatus, accountRoutes);
app.use('/api/consents', enforceMaintenance, consentRoutes);
app.use('/api/reports', enforceMaintenance, enforceAccountStatus, reportRoutes);

// Central 404 handler
app.use((req, res) => {
  sendError(res, {
    status: 404,
    code: 'NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found`,
    requestId: req.id,
  });
});

// Central Error handler (structured envelope, request id, no stack traces)
app.use(handleError);

export default app;
