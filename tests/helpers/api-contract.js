/**
 * Single source of truth for the public API surface, shared by the contract
 * test (P8.2) and the OpenAPI parity test (P9.5).
 *
 * access: public (no session needed) | session (guest session allowed, scoped)
 *       | user (registered session required) | admin (admin role required)
 */
export const API_MOUNTS = {
  'auth/auth.routes.js': '/api/auth',
  'converter/converter.routes.js': '/api/converter',
  'converter/jobs.routes.js': '/api/jobs',
  'storage/storage.routes.js': '/api/files',
  'admin/admin.routes.js': '/api/admin',
  'account/account.routes.js': '/api/account',
  'consents/consent.routes.js': '/api/consents',
  'reports/report.routes.js': '/api/reports',
};

export const INLINE_ROUTES = ['GET /api/health', 'GET /api/system/status'];

export const API_CONTRACT = {
  // Inline app routes
  'GET /api/health': 'public',
  'GET /api/system/status': 'public',

  // Auth
  'POST /api/auth/google': 'public',
  'GET /api/auth/google': 'public',
  'GET /api/auth/google/callback': 'public',
  'POST /api/auth/admin/login': 'public',
  'GET /api/auth/admin/lockout-status': 'public',
  'POST /api/auth/admin/recovery': 'public',
  'POST /api/auth/admin/reset': 'public',
  'GET /api/auth/csrf': 'public',
  'GET /api/auth/me': 'session',
  'POST /api/auth/logout': 'session',

  // Converter (guest sessions may convert)
  'POST /api/converter/upload': 'session',
  'POST /api/converter/discard': 'session',
  'POST /api/converter/inspect': 'session',
  'POST /api/converter/jobs': 'session',
  'POST /api/converter/jobs/:jobId/retry': 'session',
  'POST /api/converter/excel-to-json': 'session',
  'POST /api/converter/json-to-excel': 'session',
  'POST /api/converter/excel-to-bson': 'session',
  'POST /api/converter/extract-js-data': 'session',

  // Stored files
  'GET /api/files/download/:filename': 'user',

  // Jobs
  'GET /api/jobs': 'user',
  'GET /api/jobs/status/:jobId': 'session',
  'GET /api/jobs/download/:jobId': 'session',
  'GET /api/jobs/original/:jobId': 'session',
  'POST /api/jobs/cancel/:jobId': 'session',
  'DELETE /api/jobs/:jobId/original': 'user',
  'DELETE /api/jobs/:jobId/output': 'user',
  'DELETE /api/jobs': 'user',
  'DELETE /api/jobs/:jobId': 'user',

  // Admin console
  'GET /api/admin/dashboard': 'admin',
  'GET /api/admin/metrics': 'admin',
  'GET /api/admin/users': 'admin',
  'GET /api/admin/users/export': 'admin',
  'GET /api/admin/users/:userId': 'admin',
  'POST /api/admin/users/:userId/suspend': 'admin',
  'POST /api/admin/users/:userId/reactivate': 'admin',
  'DELETE /api/admin/users/:userId': 'admin',
  'GET /api/admin/conversions': 'admin',
  'GET /api/admin/conversions/export': 'admin',
  'GET /api/admin/conversions/:jobId': 'admin',
  'GET /api/admin/failures': 'admin',
  'GET /api/admin/logs/security': 'admin',
  'GET /api/admin/logs/security/export': 'admin',
  'GET /api/admin/logs/admin': 'admin',
  'GET /api/admin/reports': 'admin',
  'GET /api/admin/reports/:reportId': 'admin',
  'PATCH /api/admin/reports/:reportId': 'admin',
  'GET /api/admin/config': 'admin',
  'PUT /api/admin/config': 'admin',
  'POST /api/admin/config/maintenance': 'admin',
  'POST /api/admin/config/reset': 'admin',
  'GET /api/admin/system': 'admin',

  // Account
  'GET /api/account': 'user',
  'GET /api/account/sessions': 'user',
  'DELETE /api/account/sessions/:sid': 'user',
  'POST /api/account/sessions/revoke-others': 'user',
  'POST /api/account/sessions/revoke-all': 'user',
  'POST /api/account/reauthenticate': 'user',
  'DELETE /api/account': 'user',

  // Consents (identity = account or guest session)
  'GET /api/consents/current': 'session',
  'GET /api/consents/history': 'session',
  'POST /api/consents/accept': 'session',

  // User reports
  'GET /api/reports': 'user',
  'POST /api/reports': 'user',
};
