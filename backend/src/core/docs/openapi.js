/**
 * OpenAPI 3.0 description of the FazalDataConverter HTTP API (P9.5).
 *
 * The path list mirrors `tests/helpers/api-contract.js`; `tests/backend/openapi.test.js`
 * fails the build when a documented route and the served contract drift apart.
 * Docs are read-only and expose no secrets; session routes require the
 * `fdc.sid` cookie and state-changing requests need `X-CSRF-Token`.
 */

const SESSION_SECURITY = [{ sessionCookie: [] }];

const JSON_REF = (name) => ({ $ref: `#/components/schemas/${name}` });

const json = (description, schemaName) => ({
  description,
  content: { 'application/json': { schema: JSON_REF(schemaName) } },
});

const binary = (description, mediaType) => ({
  description,
  content: { [mediaType]: { schema: { type: 'string', format: 'binary' } } },
});

const csv = (description) => ({
  description,
  content: { 'text/csv': { schema: { type: 'string' } } },
});

const jsonBody = (schemaName, required = true) => ({
  required,
  content: { 'application/json': { schema: JSON_REF(schemaName) } },
});

const multipartBody = {
  required: true,
  content: {
    'multipart/form-data': {
      schema: {
        type: 'object',
        required: ['file'],
        properties: {
          file: { type: 'string', format: 'binary', description: 'Workbook, JSON, BSON, or JS file (max 50 MB)' },
          mode: { type: 'string', enum: ['normal', 'workbook'] },
          sheets: { type: 'array', items: { type: 'string' } },
          outputFilename: { type: 'string' },
          consentVersion: { type: 'string' },
          jsCode: { type: 'string', description: 'Static JavaScript data for extraction mode' },
        },
      },
    },
  },
};

const OPERATION_RESPONSES = {
  public: {
    400: { $ref: '#/components/responses/BadRequest' },
    429: { $ref: '#/components/responses/RateLimited' },
  },
  session: {
    400: { $ref: '#/components/responses/BadRequest' },
    401: { $ref: '#/components/responses/Unauthorized' },
    429: { $ref: '#/components/responses/RateLimited' },
  },
  user: {
    400: { $ref: '#/components/responses/BadRequest' },
    401: { $ref: '#/components/responses/Unauthorized' },
    429: { $ref: '#/components/responses/RateLimited' },
  },
  admin: {
    400: { $ref: '#/components/responses/BadRequest' },
    401: { $ref: '#/components/responses/Unauthorized' },
    403: { $ref: '#/components/responses/Forbidden' },
    429: { $ref: '#/components/responses/RateLimited' },
  },
};

const paths = {};

function operation(method, route, { summary, description, tag, access = 'session', requestBody, ok }) {
  const template = route.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  const pathParameters = [...route.matchAll(/:([A-Za-z0-9_]+)/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  const csrf = method === 'get' ? [] : [{ $ref: '#/components/parameters/CsrfToken' }];

  const successResponses = ok
    ? ok.description
      ? { 200: ok }
      : ok
    : { 200: { description: 'Successful response' } };

  const operationId = `${method}_${route
    .replace(/^\/api\//, '')
    .replace(/[^a-zA-Z0-9]+(.)?/g, (_match, next) => (next ? next.toUpperCase() : ''))}`;

  paths[template] ??= {};
  paths[template][method] = {
    tags: [tag],
    summary,
    operationId,
    ...(description ? { description } : {}),
    security: access === 'public' ? [] : SESSION_SECURITY,
    parameters: [...pathParameters, ...csrf],
    ...(requestBody ? { requestBody } : {}),
    responses: {
      ...successResponses,
      ...OPERATION_RESPONSES[access],
    },
  };
}

// --- System -----------------------------------------------------------------
operation('get', '/api/health', {
  summary: 'Dependency health probe',
  description: 'Pings MongoDB and Cloudflare R2 (3 s timeouts). Returns 503 when a configured dependency is down.',
  tag: 'System',
  access: 'public',
  ok: {
    200: json('Service healthy', 'HealthResponse'),
    503: json('A configured dependency is unreachable', 'HealthResponse'),
  },
});

operation('get', '/api/system/status', {
  summary: 'Public service status',
  description: 'Maintenance banner data: status, maintenance mode/message, file-size cap, server time.',
  tag: 'System',
  access: 'public',
  ok: json('Service status', 'SystemStatusResponse'),
});

// --- Auth -------------------------------------------------------------------
operation('post', '/api/auth/google', {
  summary: 'Sign in with a Google ID token',
  tag: 'Auth',
  access: 'public',
  requestBody: jsonBody('GoogleCredentialRequest'),
  ok: json('Session established', 'CurrentUserResponse'),
});

operation('get', '/api/auth/google', {
  summary: 'Start the Google OAuth redirect flow',
  tag: 'Auth',
  access: 'public',
  ok: { 302: { description: 'Redirects to Google consent' } },
});

operation('get', '/api/auth/google/callback', {
  summary: 'Google OAuth redirect callback',
  tag: 'Auth',
  access: 'public',
  ok: { 302: { description: 'Redirects to the frontend with a new session' } },
});

operation('post', '/api/auth/admin/login', {
  summary: 'Sole-admin console sign-in',
  tag: 'Auth',
  access: 'public',
  requestBody: jsonBody('AdminLoginRequest'),
  ok: json('Admin session established', 'CurrentUserResponse'),
});

operation('get', '/api/auth/admin/lockout-status', {
  summary: 'Admin lockout countdown',
  tag: 'Auth',
  access: 'public',
  ok: json('Lockout state', 'LockoutStatusResponse'),
});

operation('post', '/api/auth/admin/recovery', {
  summary: 'Request a single-use admin recovery link',
  description: 'Always answers generically so account existence is not disclosed. Sends a 15-minute single-use link by email.',
  tag: 'Auth',
  access: 'public',
  requestBody: jsonBody('AdminRecoveryRequest'),
  ok: json('Recovery request accepted', 'SuccessResponse'),
});

operation('post', '/api/auth/admin/reset', {
  summary: 'Complete admin password recovery',
  tag: 'Auth',
  access: 'public',
  requestBody: jsonBody('AdminResetRequest'),
  ok: json('Password replaced; all admin sessions revoked', 'SuccessResponse'),
});

operation('get', '/api/auth/csrf', {
  summary: 'Issue the session CSRF token',
  tag: 'Auth',
  access: 'public',
  ok: json('CSRF token', 'CsrfResponse'),
});

operation('get', '/api/auth/me', {
  summary: 'Current identity',
  description: 'Returns the registered user or a guest identity; creates a guest session when none exists.',
  tag: 'Auth',
  access: 'session',
  ok: json('Current identity', 'CurrentUserResponse'),
});

operation('post', '/api/auth/logout', {
  summary: 'Destroy the current session',
  tag: 'Auth',
  access: 'session',
  ok: json('Signed out', 'SuccessResponse'),
});

// --- Converter --------------------------------------------------------------
operation('post', '/api/converter/upload', {
  summary: 'Upload a source file',
  description: 'Stores the file under the caller session and validates extension, magic bytes, structure, and malware heuristics.',
  tag: 'Converter',
  access: 'session',
  requestBody: multipartBody,
  ok: json('Upload accepted', 'UploadResponse'),
});

operation('post', '/api/converter/discard', {
  summary: 'Discard an uploaded temp file',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('TempIdRequest'),
  ok: json('Upload discarded', 'SuccessResponse'),
});

operation('post', '/api/converter/inspect', {
  summary: 'Inspect workbook sheets and metadata',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('TempIdRequest'),
  ok: json('Workbook inspection', 'WorkbookInspectionResponse'),
});

operation('post', '/api/converter/jobs', {
  summary: 'Queue an asynchronous conversion',
  description: 'Requires an accepted consent version. Supports an Idempotency-Key header for safe retries.',
  tag: 'Converter',
  access: 'session',
  requestBody: conversionRequestBody(),
  ok: { 202: json('Job accepted', 'JobAcceptedResponse') },
});

operation('post', '/api/converter/jobs/:jobId/retry', {
  summary: 'Retry a failed conversion',
  tag: 'Converter',
  access: 'session',
  ok: { 202: json('Retry queued', 'JobAcceptedResponse') },
});

operation('post', '/api/converter/excel-to-json', {
  summary: 'Synchronous Excel → JSON conversion (legacy route)',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('SyncConversionRequest'),
  ok: json('Converted payload', 'ConversionResultResponse'),
});

operation('post', '/api/converter/json-to-excel', {
  summary: 'Synchronous JSON → Excel conversion (legacy route)',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('SyncConversionRequest'),
  ok: binary('Generated workbook', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
});

operation('post', '/api/converter/excel-to-bson', {
  summary: 'Synchronous Excel → BSON conversion (legacy route)',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('SyncConversionRequest'),
  ok: binary('BSON document stream', 'application/bson'),
});

operation('post', '/api/converter/extract-js-data', {
  summary: 'Extract static data from JavaScript without executing it',
  tag: 'Converter',
  access: 'session',
  requestBody: jsonBody('JsExtractionRequest'),
  ok: json('Extracted data', 'ConversionResultResponse'),
});

// --- Stored files -----------------------------------------------------------
operation('get', '/api/files/download/:filename', {
  summary: 'Download a stored file owned by the caller',
  description: 'Admins are metadata-only on content routes.',
  tag: 'Files',
  access: 'user',
  ok: binary('Stored file', 'application/octet-stream'),
});

// --- Jobs -------------------------------------------------------------------
operation('get', '/api/jobs', {
  summary: 'List saved conversion history',
  description: 'Page/limit/status/direction/search/sort query parameters.',
  tag: 'Jobs',
  access: 'user',
  ok: json('Paginated history', 'HistoryListResponse'),
});

operation('get', '/api/jobs/status/:jobId', {
  summary: 'Job progress and verification state',
  tag: 'Jobs',
  access: 'session',
  ok: json('Job state', 'JobStatusResponse'),
});

operation('get', '/api/jobs/download/:jobId', {
  summary: 'Download the converted output',
  tag: 'Jobs',
  access: 'session',
  ok: binary('Converted output', 'application/octet-stream'),
});

operation('get', '/api/jobs/original/:jobId', {
  summary: 'Download the stored original upload',
  tag: 'Jobs',
  access: 'session',
  ok: binary('Original upload', 'application/octet-stream'),
});

operation('post', '/api/jobs/cancel/:jobId', {
  summary: 'Cancel a pending or processing job',
  description: 'Atomic: exactly one caller wins; terminal jobs return 409.',
  tag: 'Jobs',
  access: 'session',
  ok: json('Cancelled', 'JobStatusResponse'),
});

operation('delete', '/api/jobs/:jobId/original', {
  summary: 'Delete the stored original',
  description: 'Deletes bytes before metadata; returns 202 with deletionStatus pending when a retry is required.',
  tag: 'Jobs',
  access: 'user',
  ok: json('Original deleted (or deletion pending)', 'DeletionResponse'),
});

operation('delete', '/api/jobs/:jobId/output', {
  summary: 'Delete the stored output',
  description: 'Same controlled-delete contract as the original.',
  tag: 'Jobs',
  access: 'user',
  ok: json('Output deleted (or deletion pending)', 'DeletionResponse'),
});

operation('delete', '/api/jobs', {
  summary: 'Clear the caller history',
  tag: 'Jobs',
  access: 'user',
  ok: json('History cleared', 'SuccessResponse'),
});

operation('delete', '/api/jobs/:jobId', {
  summary: 'Delete one saved conversion',
  tag: 'Jobs',
  access: 'user',
  ok: json('Conversion deleted', 'SuccessResponse'),
});

// --- Admin ------------------------------------------------------------------
const admin = (method, route, summary, ok, requestBody) =>
  operation(method, route, { summary, tag: 'Admin', access: 'admin', ok, requestBody });

admin('get', '/api/admin/dashboard', 'Dashboard totals and recent activity', json('Dashboard', 'AdminDashboardResponse'));
admin('get', '/api/admin/metrics', 'Operational metrics', json('Metrics', 'AdminMetricsResponse'));
admin('get', '/api/admin/users', 'Paginated user directory', json('Users', 'AdminUserListResponse'));
admin('get', '/api/admin/users/export', 'Export users as CSV', csv('Users CSV'));
admin('get', '/api/admin/users/:userId', 'User detail', json('User detail', 'AdminUserDetailResponse'));
admin('post', '/api/admin/users/:userId/suspend', 'Suspend a user and revoke every session', json('Suspended', 'AdminUserDetailResponse'));
admin('post', '/api/admin/users/:userId/reactivate', 'Reactivate a suspended user', json('Reactivated', 'AdminUserDetailResponse'));
admin('delete', '/api/admin/users/:userId', 'Soft-delete a user and their data', json('Deleted', 'SuccessResponse'));
admin('get', '/api/admin/conversions', 'All recorded conversions', json('Conversions', 'AdminConversionListResponse'));
admin('get', '/api/admin/conversions/export', 'Export conversions as CSV', csv('Conversions CSV'));
admin('get', '/api/admin/conversions/:jobId', 'Conversion detail with diagnostics', json('Conversion detail', 'AdminConversionDetailResponse'));
admin('get', '/api/admin/failures', 'Failed conversions', json('Failures', 'AdminConversionListResponse'));
admin('get', '/api/admin/logs/security', 'Security event log', json('Security log', 'AdminLogListResponse'));
admin('get', '/api/admin/logs/security/export', 'Export security log as CSV', csv('Security log CSV'));
admin('get', '/api/admin/logs/admin', 'Admin audit trail', json('Audit log', 'AdminLogListResponse'));
admin('get', '/api/admin/reports', 'User reports', json('Reports', 'AdminReportListResponse'));
admin('get', '/api/admin/reports/:reportId', 'Report detail', json('Report detail', 'AdminReportDetailResponse'));
admin('patch', '/api/admin/reports/:reportId', 'Triage a report', json('Report updated', 'AdminReportDetailResponse'), jsonBody('AdminReportUpdate'));
admin('get', '/api/admin/config', 'System configuration', json('Configuration', 'AdminConfigResponse'));
admin('put', '/api/admin/config', 'Update system configuration', json('Configuration updated', 'AdminConfigResponse'), jsonBody('AdminConfigUpdate'));
admin('post', '/api/admin/config/maintenance', 'Toggle maintenance mode', json('Maintenance state', 'AdminConfigResponse'), jsonBody('MaintenanceToggleRequest'));
admin('post', '/api/admin/config/reset', 'Reset configuration to defaults', json('Configuration reset', 'AdminConfigResponse'));
admin('get', '/api/admin/system', 'System health summary for the console', json('System summary', 'AdminSystemResponse'));

// --- Account ----------------------------------------------------------------
operation('get', '/api/account', {
  summary: 'Account profile and storage usage',
  tag: 'Account',
  access: 'user',
  ok: json('Account', 'AccountResponse'),
});

operation('get', '/api/account/sessions', {
  summary: 'Active device sessions',
  tag: 'Account',
  access: 'user',
  ok: json('Sessions', 'SessionListResponse'),
});

operation('delete', '/api/account/sessions/:sid', {
  summary: 'Revoke one session',
  tag: 'Account',
  access: 'user',
  ok: json('Session revoked', 'SuccessResponse'),
});

operation('post', '/api/account/sessions/revoke-others', {
  summary: 'Sign out every other device',
  tag: 'Account',
  access: 'user',
  ok: json('Other sessions revoked', 'SuccessResponse'),
});

operation('post', '/api/account/sessions/revoke-all', {
  summary: 'Sign out every device including this one',
  tag: 'Account',
  access: 'user',
  ok: json('All sessions revoked', 'SuccessResponse'),
});

operation('post', '/api/account/reauthenticate', {
  summary: 'Refresh the session after a sensitive action',
  tag: 'Account',
  access: 'user',
  ok: json('Reauthenticated', 'CurrentUserResponse'),
});

operation('delete', '/api/account', {
  summary: 'Delete the account and its stored data',
  tag: 'Account',
  access: 'user',
  ok: json('Account deleted', 'SuccessResponse'),
});

// --- Consents ---------------------------------------------------------------
operation('get', '/api/consents/current', {
  summary: 'Current consent version and acceptance state',
  tag: 'Consents',
  access: 'session',
  ok: json('Consent state', 'ConsentStatusResponse'),
});

operation('get', '/api/consents/history', {
  summary: 'Consent acceptance history',
  tag: 'Consents',
  access: 'session',
  ok: json('Consent history', 'ConsentHistoryResponse'),
});

operation('post', '/api/consents/accept', {
  summary: 'Accept the current consent version',
  tag: 'Consents',
  access: 'session',
  requestBody: jsonBody('ConsentAcceptRequest'),
  ok: json('Consent recorded', 'ConsentStatusResponse'),
});

// --- User reports -----------------------------------------------------------
operation('get', '/api/reports', {
  summary: 'List the caller reports',
  tag: 'Reports',
  access: 'user',
  ok: json('Reports', 'ReportListResponse'),
});

operation('post', '/api/reports', {
  summary: 'Submit a problem report',
  tag: 'Reports',
  access: 'user',
  requestBody: jsonBody('ReportCreateRequest'),
  ok: json('Report submitted', 'ReportResponse'),
});

function conversionRequestBody() {
  return {
    required: true,
    content: {
      'multipart/form-data': {
        schema: {
          type: 'object',
          required: ['tempId'],
          properties: {
            tempId: { type: 'string', description: 'Id returned by POST /api/converter/upload' },
            mode: { type: 'string', enum: ['normal', 'workbook'] },
            sheets: { type: 'array', items: { type: 'string' } },
            outputFilename: { type: 'string' },
            consentVersion: { type: 'string' },
          },
        },
      },
    },
  };
}

const EVENT_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    type: { type: 'string' },
    message: { type: 'string' },
    timestamp: { type: 'string', format: 'date-time' },
  },
};

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'FazalDataConverter API',
    version: '1.0.0',
    description:
      'Convert Excel (.xlsx, .xls, .xlsm) to JSON/BSON and JSON back to Excel. ' +
      'Sessions use the httpOnly `fdc.sid` cookie; state-changing requests must send ' +
      '`X-CSRF-Token` issued by GET /api/auth/csrf. Admin routes require the admin role. ' +
      'Uploads are capped at 50 MB and macros/scripts are never executed.',
  },
  servers: [{ url: '/', description: 'Same origin' }],
  tags: [
    { name: 'System', description: 'Health and public status' },
    { name: 'Auth', description: 'Google sign-in, admin login, CSRF, recovery' },
    { name: 'Converter', description: 'Uploads and conversion jobs' },
    { name: 'Jobs', description: 'Job state, outputs, history' },
    { name: 'Files', description: 'Stored file downloads' },
    { name: 'Admin', description: 'Sole-admin console (admin role)' },
    { name: 'Account', description: 'Profile, sessions, deletion' },
    { name: 'Consents', description: 'Versioned data-processing consent' },
    { name: 'Reports', description: 'User problem reports' },
  ],
  components: {
    securitySchemes: {
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'fdc.sid',
        description: 'Signed httpOnly session cookie (guest or registered).',
      },
    },
    parameters: {
      CsrfToken: {
        name: 'X-CSRF-Token',
        in: 'header',
        required: true,
        schema: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        description: 'Double-submit token from GET /api/auth/csrf; required on every state-changing request.',
      },
    },
    responses: {
      BadRequest: {
        description: 'Invalid request input',
        content: { 'application/json': { schema: JSON_REF('ErrorEnvelope') } },
      },
      Unauthorized: {
        description: 'No valid session',
        content: { 'application/json': { schema: JSON_REF('ErrorEnvelope') } },
      },
      Forbidden: {
        description: 'Authenticated but not allowed',
        content: { 'application/json': { schema: JSON_REF('ErrorEnvelope') } },
      },
      NotFound: {
        description: 'Resource not found',
        content: { 'application/json': { schema: JSON_REF('ErrorEnvelope') } },
      },
      RateLimited: {
        description: 'Rate limit exceeded',
        content: { 'application/json': { schema: JSON_REF('ErrorEnvelope') } },
      },
    },
    schemas: {
      ErrorEnvelope: {
        type: 'object',
        required: ['success', 'error', 'message'],
        properties: {
          success: { type: 'boolean' },
          error: { type: 'string', example: 'VALIDATION_ERROR' },
          message: { type: 'string' },
          requestId: { type: 'string', format: 'uuid' },
          status: { type: 'integer' },
        },
      },
      SuccessResponse: {
        type: 'object',
        properties: { success: { type: 'boolean' }, message: { type: 'string' } },
      },
      HealthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'unhealthy'] },
          success: { type: 'boolean' },
          service: { type: 'string' },
          uptime: { type: 'number' },
          timestamp: { type: 'string', format: 'date-time' },
          checks: {
            type: 'object',
            properties: {
              database: { $ref: '#/components/schemas/DependencyCheck' },
              storage: { $ref: '#/components/schemas/DependencyCheck' },
            },
          },
          limits: {
            type: 'object',
            properties: {
              maxFileSize: { type: 'string', example: '50 MB' },
              dataOnlyMode: { type: 'boolean' },
            },
          },
        },
      },
      DependencyCheck: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['up', 'down', 'not_configured'] },
          detail: { type: 'string' },
        },
      },
      SystemStatusResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              maintenanceMode: { type: 'boolean' },
              maintenanceMessage: { type: 'string' },
              maxFileSizeMb: { type: 'number' },
              serverTime: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      CsrfResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          csrfToken: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        },
      },
      CurrentUserResponse: {
        type: 'object',
        properties: {
          authenticated: { type: 'boolean' },
          user: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              email: { type: 'string', format: 'email' },
              name: { type: 'string' },
              role: { type: 'string', enum: ['guest', 'registered', 'admin'] },
              avatarUrl: { type: 'string' },
            },
          },
        },
      },
      LockoutStatusResponse: {
        type: 'object',
        properties: {
          locked: { type: 'boolean' },
          attemptsRemaining: { type: 'integer' },
          lockedUntil: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      GoogleCredentialRequest: {
        type: 'object',
        required: ['credential'],
        properties: { credential: { type: 'string', description: 'Google ID token from the sign-in button' } },
      },
      AdminLoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 1 },
        },
      },
      AdminRecoveryRequest: {
        type: 'object',
        required: ['email'],
        properties: { email: { type: 'string', format: 'email' } },
      },
      AdminResetRequest: {
        type: 'object',
        required: ['token', 'password'],
        properties: {
          token: { type: 'string' },
          password: { type: 'string', minLength: 12 },
        },
      },
      TempIdRequest: {
        type: 'object',
        required: ['tempId'],
        properties: { tempId: { type: 'string' } },
      },
      SyncConversionRequest: {
        type: 'object',
        properties: {
          tempId: { type: 'string' },
          jsCode: { type: 'string' },
          mode: { type: 'string', enum: ['normal', 'workbook'] },
          sheets: { type: 'array', items: { type: 'string' } },
          outputFilename: { type: 'string' },
        },
      },
      JsExtractionRequest: {
        type: 'object',
        properties: {
          tempId: { type: 'string' },
          jsCode: { type: 'string' },
          outputFilename: { type: 'string' },
        },
      },
      UploadResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          tempId: { type: 'string' },
          file: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              sizeBytes: { type: 'integer' },
              type: { type: 'string' },
            },
          },
        },
      },
      WorkbookInspectionResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          sheets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                index: { type: 'integer' },
                rowCount: { type: 'integer' },
                columnCount: { type: 'integer' },
                hidden: { type: 'boolean' },
              },
            },
          },
        },
      },
      JobAcceptedResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          job: { $ref: '#/components/schemas/JobSummary' },
          capacity: {
            type: 'object',
            properties: {
              saved: { type: 'boolean' },
              reason: { type: 'string', nullable: true },
              message: { type: 'string' },
            },
          },
        },
      },
      JobSummary: {
        type: 'object',
        properties: {
          jobId: { type: 'string' },
          direction: { type: 'string', example: 'excel-json' },
          status: { type: 'string', enum: ['pending', 'processing', 'completed', 'failed', 'cancelled'] },
          progress: { type: 'integer', minimum: 0, maximum: 100 },
          stage: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      JobStatusResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { $ref: '#/components/schemas/JobSummary' },
        },
      },
      DeletionResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          deletionStatus: { type: 'string', enum: ['deleted', 'pending'] },
          originalAvailable: { type: 'boolean' },
          outputAvailable: { type: 'boolean' },
        },
      },
      ConversionResultResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {},
          verification: { $ref: '#/components/schemas/Verification' },
        },
      },
      Verification: {
        type: 'object',
        properties: {
          verified: { type: 'boolean' },
          coveragePct: { type: 'number' },
          totalElements: { type: 'integer' },
          errors: { type: 'array', items: { type: 'string' } },
        },
      },
      HistoryListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { $ref: '#/components/schemas/JobSummary' } },
          pagination: { $ref: '#/components/schemas/Pagination' },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer' },
          limit: { type: 'integer' },
          total: { type: 'integer' },
          totalPages: { type: 'integer' },
        },
      },
      AccountResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              email: { type: 'string', format: 'email' },
              name: { type: 'string' },
              storageUsedBytes: { type: 'integer' },
              historyCount: { type: 'integer' },
              historyLimit: { type: 'integer' },
            },
          },
        },
      },
      SessionInfo: {
        type: 'object',
        properties: {
          sid: { type: 'string' },
          userAgent: { type: 'string' },
          ip: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          lastActiveAt: { type: 'string', format: 'date-time' },
          current: { type: 'boolean' },
        },
      },
      SessionListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { $ref: '#/components/schemas/SessionInfo' } },
        },
      },
      ConsentStatusResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              currentVersion: { type: 'string' },
              accepted: { type: 'boolean' },
              acceptedAt: { type: 'string', format: 'date-time', nullable: true },
              effectiveDate: { type: 'string' },
            },
          },
        },
      },
      ConsentHistoryResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                consentVersion: { type: 'string' },
                acceptedAt: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
      ConsentAcceptRequest: {
        type: 'object',
        required: ['version'],
        properties: { version: { type: 'string' } },
      },
      ReportCreateRequest: {
        type: 'object',
        required: ['subject', 'message'],
        properties: {
          subject: { type: 'string', minLength: 3, maxLength: 200 },
          message: { type: 'string', minLength: 10, maxLength: 5000 },
        },
      },
      ReportResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              subject: { type: 'string' },
              status: { type: 'string' },
              createdAt: { type: 'string', format: 'date-time' },
            },
          },
        },
      },
      ReportListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { $ref: '#/components/schemas/ReportResponse' } },
        },
      },
      AdminDashboardResponse: { type: 'object', properties: { success: { type: 'boolean' }, data: { type: 'object' } } },
      AdminMetricsResponse: { type: 'object', properties: { success: { type: 'boolean' }, data: { type: 'object' } } },
      AdminUserListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { $ref: '#/components/schemas/AdminUser' } },
          pagination: { $ref: '#/components/schemas/Pagination' },
        },
      },
      AdminUserDetailResponse: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: { $ref: '#/components/schemas/AdminUser' } },
      },
      AdminUser: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          email: { type: 'string', format: 'email' },
          name: { type: 'string' },
          status: { type: 'string', enum: ['active', 'suspended', 'deleted'] },
          role: { type: 'string' },
          conversionCount: { type: 'integer' },
          storageBytes: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          lastLoginAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      AdminConversionListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { $ref: '#/components/schemas/JobSummary' } },
          pagination: { $ref: '#/components/schemas/Pagination' },
        },
      },
      AdminConversionDetailResponse: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: { type: 'object' } },
      },
      AdminLogListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: EVENT_SCHEMA },
          pagination: { $ref: '#/components/schemas/Pagination' },
        },
      },
      AdminReportListResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: { type: 'array', items: { type: 'object' } },
          pagination: { $ref: '#/components/schemas/Pagination' },
        },
      },
      AdminReportDetailResponse: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: { type: 'object' } },
      },
      AdminReportUpdate: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['open', 'in_review', 'resolved', 'dismissed'] },
          adminNotes: { type: 'string', maxLength: 5000 },
        },
      },
      AdminConfigResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              maxFileSizeMb: { type: 'number' },
              maintenanceMode: { type: 'boolean' },
              maintenanceMessage: { type: 'string' },
              historyLimit: { type: 'integer' },
              storageQuotaMb: { type: 'number' },
            },
          },
        },
      },
      AdminConfigUpdate: {
        type: 'object',
        properties: {
          maxFileSizeMb: { type: 'number', minimum: 1, maximum: 50 },
          maintenanceMode: { type: 'boolean' },
          maintenanceMessage: { type: 'string' },
        },
      },
      MaintenanceToggleRequest: {
        type: 'object',
        required: ['enabled'],
        properties: {
          enabled: { type: 'boolean' },
          message: { type: 'string' },
        },
      },
      AdminSystemResponse: {
        type: 'object',
        properties: { success: { type: 'boolean' }, data: { type: 'object' } },
      },
    },
  },
  paths,
};

export default openApiSpec;
