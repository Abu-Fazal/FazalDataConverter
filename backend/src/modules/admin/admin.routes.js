import express from 'express';
import { z } from 'zod';
import { requireAdmin } from '../../core/middleware/authorization.middleware.js';
import { sendCsv } from '../../core/utils/common.utils.js';
import {
  SECURITY_EVENT_TYPES,
  buildConversionsCsv,
  buildSecurityCsv,
  buildUsersCsv,
  deleteUser,
  getConfig,
  getConversionDetail,
  getConversionStats,
  getDashboard,
  getFailureReport,
  getSecurityLogs,
  getUserDetail,
  getSystemStatus,
  listConversions,
  listUsers,
  reactivateUser,
  recordExport,
  resetConfig,
  saveConfig,
  setMaintenanceMode,
  suspendUser,
} from './admin.service.js';
import {
  getAdminReport,
  getAdminReports,
  setReportStatus,
} from '../reports/report.service.js';
import {
  AUDIT_ACTION_TYPES,
  listAuditLogs,
  recordAudit,
} from './admin-audit.repository.js';
import { revokeUserSessions } from '../auth/auth.service.js';

const router = express.Router();

// Sole Admin console — every route below is admin-only (PRD §3.5).
router.use(requireAdmin);

function auditContext(req) {
  return {
    actorEmail: req.session?.user?.email || null,
    sourceIp: req.ip || req.socket?.remoteAddress || 'unknown',
  };
}

function audit(req, actionType, { resourceType = null, resourceId = null, metadata = {}, outcome = 'success' } = {}) {
  const context = auditContext(req);
  return recordAudit({
    actionType,
    adminEmail: context.actorEmail,
    sourceIp: context.sourceIp,
    resourceType,
    resourceId: resourceId != null ? String(resourceId) : null,
    metadata,
    outcome,
  });
}

function dateStamp() {
  return new Date().toISOString().slice(0, 10);
}

const userIdSchema = z.string().trim().min(3).max(64);
const userParamsSchema = z.object({ userId: userIdSchema });
const jobParamsSchema = z.object({ jobId: z.string().trim().min(3).max(128) });

const reportParamsSchema = z.object({ reportId: z.string().trim().min(1).max(80) });

const reportFiltersSchema = z.object({
  status: z.enum(['all', 'open', 'in_review', 'resolved', 'dismissed']).optional().default('all'),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const reportUpdateSchema = z.object({
  status: z.enum(['open', 'in_review', 'resolved', 'dismissed']),
  adminNotes: z.string().trim().max(2000).optional(),
});

const auditFiltersSchema = z.object({
  actionType: z
    .enum(AUDIT_ACTION_TYPES.map((action) => action.id))
    .optional()
    .default('all'),
  range: z.enum(['all', '24h', '7d', '30d']).optional().default('all'),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const userFiltersSchema = z.object({
  query: z.string().trim().max(120).optional().default(''),
  status: z.enum(['all', 'active', 'suspended', 'deleted']).optional().default('all'),
  activity: z.enum(['all', 'active', 'idle']).optional().default('all'),
  joined: z.enum(['all', '30d', 'quarter', 'ytd']).optional().default('all'),
  sort: z.enum(['newest', 'oldest', 'name', 'conversions', 'storage']).optional().default('newest'),
});

const conversionFiltersSchema = z.object({
  query: z.string().trim().max(120).optional().default(''),
  status: z
    .enum(['all', 'active', 'pending', 'processing', 'completed', 'failed', 'cancelled'])
    .optional()
    .default('all'),
  direction: z.enum(['all', 'excel-json', 'json-excel', 'excel-bson', 'bson-excel', 'js-extract']).optional().default('all'),
  range: z.enum(['all', '24h', '7d', '30d']).optional().default('all'),
});

const failureFiltersSchema = z.object({
  query: z.string().trim().max(120).optional().default(''),
  category: z
    .enum(['all', 'Timeout', 'Invalid Format', 'Invalid Data', 'Resource Limit', 'Processing Error', 'Unknown'])
    .optional()
    .default('all'),
  range: z.enum(['all', '24h', '7d', '30d']).optional().default('all'),
});

const securityFiltersSchema = z.object({
  eventType: z
    .enum(SECURITY_EVENT_TYPES.map((event) => event.id))
    .optional()
    .default('all'),
  range: z.enum(['all', '24h', '7d', '30d', '1y']).optional().default('all'),
  ip: z.string().trim().max(64).optional().default(''),
});

const configSchema = z
  .object({
    maxFileSizeMb: z.number().int().min(5).max(50),
    smallFileSlaSeconds: z.number().int().min(1).max(300),
    largeFileSlaSeconds: z.number().int().min(5).max(900),
    memoryLimitMb: z.number().int().min(32).max(4096),
    maxNestingDepth: z.number().int().min(1).max(64),
    quarantineHours: z.number().int().min(1).max(720),
    maintenanceMode: z.boolean(),
    maintenanceMessage: z.string().trim().min(1).max(500),
  })
  .strict();

function invalid(res, details) {
  return res.status(400).json({
    error: 'INVALID_REQUEST',
    message: 'The request payload is invalid.',
    details: details ?? undefined,
  });
}

/**
 * GET /api/admin/dashboard
 * Aggregated overview metrics, direction split, and recent activity (PRD §8.1).
 */
router.get('/dashboard', async (req, res) => {
  res.status(200).json({ success: true, data: await getDashboard() });
});

/**
 * GET /api/admin/metrics
 * Backward-compatible flat metrics summary used by earlier shells.
 */
router.get('/metrics', async (req, res) => {
  const dashboard = await getDashboard();
  res.status(200).json({
    success: true,
    data: {
      ...dashboard.metrics,
      systemStatus: dashboard.system.status,
      maintenanceMode: dashboard.system.maintenanceMode,
      storageUsedMb: Math.round((dashboard.metrics.storageUsedBytes / (1024 * 1024)) * 10) / 10,
    },
  });
});

/**
 * GET /api/admin/users
 * Registered user directory with search, status/activity/joined filters (PRD §8.2).
 */
router.get('/users', async (req, res) => {
  const parsed = userFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const users = await listUsers(parsed.data);
  res.status(200).json({
    success: true,
    data: users,
    total: users.length,
    filters: parsed.data,
  });
});

/**
 * GET /api/admin/users/export
 * CSV report of the filtered user directory (metadata only, PRD §8.4).
 */
router.get('/users/export', async (req, res) => {
  const parsed = userFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const users = await listUsers(parsed.data);
  const { headers, data } = buildUsersCsv(users);
  recordExport('USER_EXPORTED', { count: users.length, filters: parsed.data }, auditContext(req));
  await audit(req, 'USER_EXPORTED', { resourceType: 'user', metadata: { count: users.length, filters: parsed.data } });
  sendCsv(res, `fazal-users-${dateStamp()}.csv`, headers, data);
});

/**
 * GET /api/admin/users/:userId
 * Metadata detail for one user — never file contents (PRD §8.2).
 */
router.get('/users/:userId', async (req, res) => {
  const params = userParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const detail = await getUserDetail(params.data.userId);
  if (!detail) {
    return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'No user matches this identifier.' });
  }
  res.status(200).json({ success: true, data: detail });
});

/**
 * POST /api/admin/users/:userId/suspend
 * Suspends a registered user; their session is rejected on the next request.
 */
router.post('/users/:userId/suspend', async (req, res) => {
  const params = userParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const parsed = z
    .object({ reason: z.string().trim().max(280).optional() })
    .safeParse(req.body ?? {});
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await suspendUser(params.data.userId, {
    reason: parsed.data.reason,
    ...auditContext(req),
  });
  if (result.error === 'USER_NOT_FOUND') {
    return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'No user matches this identifier.' });
  }
  if (result.error === 'USER_DELETED') {
    return res.status(409).json({ error: 'USER_DELETED', message: 'Deleted accounts cannot be suspended.' });
  }
  if (result.error === 'UPDATE_FAILED') {
    return res.status(500).json({ error: 'UPDATE_FAILED', message: 'Account suspension could not be completed. Please retry.' });
  }

  // Suspend means signed out everywhere: destroy every stored session for the
  // account so already-open devices lose access immediately (TRD §11.4).
  const { revoked } = await revokeUserSessions(req.sessionStore, {
    email: result.user?.email || null,
  });

  await audit(req, 'USER_SUSPENDED', {
    resourceType: 'user',
    resourceId: params.data.userId,
    metadata: { reason: parsed.data.reason || null, changed: result.changed, revokedSessions: revoked },
  });

  res.status(200).json({
    success: true,
    user: result.user,
    changed: result.changed,
    revokedSessions: revoked,
    message: result.changed ? 'User account suspended.' : 'User was already suspended.',
  });
});

/**
 * POST /api/admin/users/:userId/reactivate
 */
router.post('/users/:userId/reactivate', async (req, res) => {
  const params = userParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const result = await reactivateUser(params.data.userId, auditContext(req));
  if (result.error === 'USER_NOT_FOUND') {
    return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'No user matches this identifier.' });
  }
  if (result.error === 'USER_DELETED') {
    return res.status(409).json({ error: 'USER_DELETED', message: 'Deleted accounts cannot be reactivated.' });
  }
  if (result.error === 'UPDATE_FAILED') {
    return res.status(500).json({ error: 'UPDATE_FAILED', message: 'Account reactivation could not be completed. Please retry.' });
  }

  await audit(req, 'USER_REACTIVATED', {
    resourceType: 'user',
    resourceId: params.data.userId,
    metadata: { changed: result.changed },
  });

  res.status(200).json({
    success: true,
    user: result.user,
    changed: result.changed,
    message: result.changed ? 'User account reactivated.' : 'User was already active.',
  });
});

/**
 * DELETE /api/admin/users/:userId
 * Permanently removes the account and stored data after explicit confirmation (PRD §8.2).
 */
router.delete('/users/:userId', async (req, res) => {
  const params = userParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const parsed = z.object({ confirmation: z.string().trim().max(32) }).safeParse(req.body ?? {});
  if (!parsed.success || parsed.data.confirmation !== 'DELETE') {
    return res.status(400).json({
      error: 'CONFIRMATION_MISMATCH',
      message: 'Type DELETE to confirm permanent account removal.',
    });
  }

  const result = await deleteUser(params.data.userId, auditContext(req));
  if (result.error === 'USER_NOT_FOUND') {
    return res.status(404).json({ error: 'USER_NOT_FOUND', message: 'No user matches this identifier.' });
  }
  if (result.error === 'USER_DELETED') {
    return res.status(409).json({ error: 'USER_DELETED', message: 'This account is already deleted.' });
  }
  if (result.error === 'DELETION_FAILED') {
    return res.status(500).json({ error: 'DELETION_FAILED', message: 'Account deletion could not be completed. Please retry.' });
  }

  await audit(req, 'USER_DELETED', {
    resourceType: 'user',
    resourceId: params.data.userId,
    metadata: { removedJobs: result.removedJobs, purgedFiles: result.purgedFiles },
  });

  res.status(200).json({
    success: true,
    removedJobs: result.removedJobs,
    purgedFiles: result.purgedFiles,
    user: result.user,
    message: 'User account and stored data permanently deleted.',
  });
});

/**
 * GET /api/admin/conversions
 * All conversion jobs with owner metadata, filters, and status (PRD §8.3).
 */
router.get('/conversions', async (req, res) => {
  const parsed = conversionFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const jobs = await listConversions(parsed.data);
  res.status(200).json({
    success: true,
    data: jobs,
    stats: await getConversionStats(),
    total: jobs.length,
    filters: parsed.data,
  });
});

/**
 * GET /api/admin/conversions/export
 */
router.get('/conversions/export', async (req, res) => {
  const parsed = conversionFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const jobs = await listConversions(parsed.data);
  const { headers, data } = buildConversionsCsv(jobs);
  recordExport('JOBS_EXPORTED', { count: jobs.length, filters: parsed.data }, auditContext(req));
  await audit(req, 'JOBS_EXPORTED', { resourceType: 'conversion', metadata: { count: jobs.length, filters: parsed.data } });
  sendCsv(res, `fazal-conversions-${dateStamp()}.csv`, headers, data);
});

/**
 * GET /api/admin/conversions/:jobId
 * Full metadata + validation diagnostics for one job.
 */
router.get('/conversions/:jobId', async (req, res) => {
  const params = jobParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const detail = await getConversionDetail(params.data.jobId);
  if (!detail) {
    return res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'No conversion job matches this identifier.' });
  }
  res.status(200).json({ success: true, data: detail });
});

/**
 * GET /api/admin/failures
 * Failure log with category breakdown and diagnostics (PRD §8.3).
 */
router.get('/failures', async (req, res) => {
  const parsed = failureFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const report = await getFailureReport(parsed.data);
  res.status(200).json({
    success: true,
    data: report.jobs,
    stats: report.stats,
    categories: report.categories,
    total: report.jobs.length,
    filters: parsed.data,
  });
});

/**
 * GET /api/admin/logs/security
 * Read-only immutable security ledger, 1-year retention (PRD §3.8).
 */
router.get('/logs/security', (req, res) => {
  const parsed = securityFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const report = getSecurityLogs(parsed.data);
  res.status(200).json({
    success: true,
    data: report.logs,
    summary: report.summary,
    eventTypes: report.eventTypes,
    total: report.logs.length,
    filters: parsed.data,
  });
});

/**
 * GET /api/admin/logs/security/export
 * CSV export of the filtered ledger; the export itself is audited (PRD §3.8).
 */
router.get('/logs/security/export', async (req, res) => {
  const parsed = securityFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const report = getSecurityLogs(parsed.data);
  const { headers, data } = buildSecurityCsv(report.logs);
  recordExport('SECURITY_LOG_EXPORTED', { count: report.logs.length, filters: parsed.data }, auditContext(req));
  await audit(req, 'SECURITY_LOG_EXPORTED', { resourceType: 'security_log', metadata: { count: report.logs.length, filters: parsed.data } });
  sendCsv(res, `fazal-security-logs-${dateStamp()}.csv`, headers, data);
});

/**
 * GET /api/admin/logs/admin
 * Append-only audit trail of sensitive admin actions (TRD §9.3.7, §10.7.F).
 */
router.get('/logs/admin', async (req, res) => {
  const parsed = auditFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await listAuditLogs(parsed.data);
  res.status(200).json({
    success: true,
    data: result.items,
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    actionTypes: AUDIT_ACTION_TYPES,
    filters: parsed.data,
  });
});

/**
 * GET /api/admin/reports
 * User-submitted issue triage list with status filter + paging (PRD §8.4).
 */
router.get('/reports', async (req, res) => {
  const parsed = reportFiltersSchema.safeParse(req.query);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await getAdminReports(parsed.data);
  res.status(200).json({ success: true, data: result });
});

/**
 * GET /api/admin/reports/:reportId
 * Full report detail for the triage drawer.
 */
router.get('/reports/:reportId', async (req, res) => {
  const parsed = reportParamsSchema.safeParse(req.params);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const report = await getAdminReport(parsed.data.reportId);
  if (!report) return res.status(404).json({ error: 'REPORT_NOT_FOUND', message: 'Report not found.' });
  res.status(200).json({ success: true, data: report });
});

/**
 * PATCH /api/admin/reports/:reportId
 * Updates the triage status and optional admin notes (TRD §10.7.E).
 */
router.patch('/reports/:reportId', async (req, res) => {
  const params = reportParamsSchema.safeParse(req.params);
  if (!params.success) return invalid(res, params.error.issues);

  const body = reportUpdateSchema.safeParse(req.body);
  if (!body.success) return invalid(res, body.error.issues);

  const report = await setReportStatus(params.data.reportId, {
    status: body.data.status,
    adminNotes: body.data.adminNotes ?? null,
  });
  if (!report) return res.status(404).json({ error: 'REPORT_NOT_FOUND', message: 'Report not found.' });

  await audit(req, 'REPORT_STATUS_UPDATED', {
    resourceType: 'report',
    resourceId: params.data.reportId,
    metadata: { status: body.data.status, hasNotes: Boolean(body.data.adminNotes) },
  });

  res.status(200).json({ success: true, data: report });
});

/**
 * GET /api/admin/config
 * Current engine configuration with defaults for reset (PRD §3.4).
 */
router.get('/config', async (req, res) => {
  res.status(200).json({ success: true, data: await getConfig() });
});

/**
 * PUT /api/admin/config
 * Validates and applies the full configuration; maintenance is audited.
 */
router.put('/config', async (req, res) => {
  const parsed = configSchema.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await saveConfig(parsed.data, auditContext(req));
  await audit(req, 'CONFIG_UPDATED', {
    resourceType: 'config',
    metadata: {
      maintenanceMode: parsed.data.maintenanceMode,
      maxFileSizeMb: parsed.data.maxFileSizeMb,
    },
  });
  res.status(200).json({
    success: true,
    data: result,
    message: 'System configuration saved.',
  });
});

/**
 * POST /api/admin/config/maintenance
 * Toggles maintenance mode with an explicit consent flag (PRD §3.7).
 */
router.post('/config/maintenance', async (req, res) => {
  const parsed = z
    .object({
      enabled: z.boolean(),
      message: z.string().trim().max(500).optional(),
      consent: z.literal(true),
    })
    .safeParse(req.body ?? {});
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await setMaintenanceMode(parsed.data, auditContext(req));
  await audit(req, 'MAINTENANCE_TOGGLED', {
    resourceType: 'config',
    metadata: { enabled: parsed.data.enabled, message: parsed.data.message ?? null },
  });
  res.status(200).json({
    success: true,
    data: result,
    message: parsed.data.enabled ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.',
  });
});

/**
 * POST /api/admin/config/reset
 * Restores factory defaults; audited as a configuration change.
 */
router.post('/config/reset', async (req, res) => {
  const parsed = z.object({ consent: z.literal(true) }).safeParse(req.body ?? {});
  if (!parsed.success) return invalid(res, parsed.error.issues);

  const result = await resetConfig(auditContext(req));
  await audit(req, 'CONFIG_RESET', { resourceType: 'config' });
  res.status(200).json({
    success: true,
    data: result,
    message: 'Configuration restored to defaults.',
  });
});

/**
 * GET /api/admin/system
 */
router.get('/system', async (req, res) => {
  res.status(200).json({ success: true, data: await getSystemStatus() });
});

export default router;