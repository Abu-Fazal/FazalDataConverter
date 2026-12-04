import { AdminLog } from './admin-audit.model.js';
import { isDbReady } from '../history/conversion.repository.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Admin action audit trail (PRD §3.4/§8.5, TRD §9.3.7). Sensitive actions are
 * append-only; records live in the `adminLogs` collection with an in-memory
 * fallback while the database is unavailable.
 */

const memoryLogs = [];
let memorySequence = 0;

export const AUDIT_ACTION_TYPES = [
  { id: 'all', label: 'All Actions' },
  { id: 'USER_SUSPENDED', label: 'User Suspended' },
  { id: 'USER_REACTIVATED', label: 'User Reactivated' },
  { id: 'USER_DELETED', label: 'User Deleted' },
  { id: 'USER_EXPORTED', label: 'Users Exported' },
  { id: 'JOBS_EXPORTED', label: 'Conversion Jobs Exported' },
  { id: 'SECURITY_LOG_EXPORTED', label: 'Security Logs Exported' },
  { id: 'CONFIG_UPDATED', label: 'Configuration Updated' },
  { id: 'CONFIG_RESET', label: 'Configuration Reset' },
  { id: 'MAINTENANCE_TOGGLED', label: 'Maintenance Toggled' },
  { id: 'REPORT_STATUS_UPDATED', label: 'Report Status Updated' },
];

const RANGE_MS = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000, '30d': 30 * 24 * 60 * 60 * 1000 };

function serialize(record) {
  return {
    id: String(record._id ?? record.id),
    adminEmail: record.adminEmail ?? null,
    actionType: record.actionType,
    resourceType: record.resourceType ?? null,
    resourceId: record.resourceId ?? null,
    sourceIp: record.sourceIp ?? null,
    outcome: record.outcome ?? null,
    metadata: record.metadata ?? {},
    timestamp: record.timestamp ? new Date(record.timestamp).toISOString() : null,
  };
}

export async function recordAudit({
  actionType,
  adminEmail = null,
  resourceType = null,
  resourceId = null,
  sourceIp = null,
  outcome = 'success',
  metadata = {},
}) {
  const timestamp = new Date();

  if (isDbReady()) {
    try {
      const doc = await AdminLog.create({
        adminEmail,
        actionType,
        resourceType,
        resourceId,
        sourceIp,
        outcome,
        metadata,
        timestamp,
      });
      return serialize(doc);
    } catch (error) {
      logger.warn('Audit write failed; using in-memory log', { error: error.message });
    }
  }

  memorySequence += 1;
  const record = {
    id: `aud_${memorySequence}`,
    adminEmail,
    actionType,
    resourceType,
    resourceId,
    sourceIp,
    outcome,
    metadata,
    timestamp,
  };
  memoryLogs.push(record);
  if (memoryLogs.length > 1000) memoryLogs.splice(0, memoryLogs.length - 1000);
  return serialize(record);
}

export async function listAuditLogs({ actionType = 'all', range = 'all', page = 1, pageSize = 20 } = {}) {
  const cutoff = RANGE_MS[range] ? Date.now() - RANGE_MS[range] : 0;

  if (isDbReady()) {
    try {
      const query = {};
      if (actionType !== 'all') query.actionType = actionType;
      if (cutoff) query.timestamp = { $gte: new Date(cutoff) };

      const [docs, total] = await Promise.all([
        AdminLog.find(query)
          .sort({ timestamp: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        AdminLog.countDocuments(query),
      ]);
      return { items: docs.map(serialize), total, page, pageSize };
    } catch (error) {
      logger.warn('Audit list lookup failed; using in-memory log', { error: error.message });
    }
  }

  const filtered = memoryLogs
    .filter((record) => actionType === 'all' || record.actionType === actionType)
    .filter((record) => !cutoff || new Date(record.timestamp).getTime() >= cutoff)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize).map(serialize),
    total: filtered.length,
    page,
    pageSize,
  };
}

/** Test/reset hook so suites do not leak state across cases. */
export function clearMemoryAuditLogs() {
  memoryLogs.length = 0;
  memorySequence = 0;
}
