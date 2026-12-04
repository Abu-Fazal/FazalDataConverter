import mongoose from 'mongoose';
import { Report } from '../admin/report.model.js';
import { isDbReady, toObjectId } from '../history/conversion.repository.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Report persistence (TRD §9.3.8). Registered users create reports that the
 * Admin console triages; database-down periods fall back to an in-memory log.
 */

const memoryReports = [];
let memorySequence = 0;

function serialize(record, user = null) {
  const populated = record.userId && typeof record.userId === 'object' ? record.userId : null;
  return {
    id: String(record._id ?? record.id),
    userId: populated ? String(populated._id) : record.userId ? String(record.userId) : null,
    user: populated
      ? { id: String(populated._id), email: populated.email || null, name: populated.name || null }
      : user,
    subject: record.subject,
    message: record.message,
    status: record.reportStatus,
    adminNotes: record.adminNotes ?? null,
    resolvedAt: record.resolvedAt ? new Date(record.resolvedAt).toISOString() : null,
    createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
    updatedAt: record.updatedAt ? new Date(record.updatedAt).toISOString() : null,
  };
}

export async function createReport({ userId, user = null, subject, message }) {
  if (isDbReady() && toObjectId(userId)) {
    try {
      const doc = await Report.create({ userId: toObjectId(userId), subject, message });
      return serialize(doc);
    } catch (error) {
      logger.warn('Report write failed; using in-memory log', { error: error.message });
    }
  }

  memorySequence += 1;
  const now = new Date();
  const record = {
    id: `rep_${memorySequence}`,
    userId,
    user,
    subject,
    message,
    reportStatus: 'open',
    adminNotes: null,
    resolvedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  memoryReports.push(record);
  return serialize(record, user);
}

export async function listReportsForUser(userId, { pageSize = 25 } = {}) {
  if (isDbReady() && toObjectId(userId)) {
    try {
      const docs = await Report.find({ userId: toObjectId(userId) })
        .sort({ createdAt: -1 })
        .limit(pageSize)
        .lean();
      if (docs.length) return docs.map((doc) => serialize(doc));
    } catch (error) {
      logger.warn('Report history lookup failed; using in-memory log', { error: error.message });
    }
  }

  return memoryReports
    .filter((record) => String(record.userId) === String(userId))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, pageSize)
    .map((record) => serialize(record, record.user));
}

export async function listReports({ status = 'all', page = 1, pageSize = 20 } = {}) {
  if (isDbReady()) {
    try {
      const query = status === 'all' ? {} : { reportStatus: status };
      const [docs, total, counts] = await Promise.all([
        Report.find(query)
          .sort({ createdAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .populate('userId', 'email name')
          .lean(),
        Report.countDocuments(query),
        Report.aggregate([{ $group: { _id: '$reportStatus', count: { $sum: 1 } } }]),
      ]);
      return {
        items: docs.map((doc) => serialize(doc)),
        total,
        page,
        pageSize,
        counts: Object.fromEntries(counts.map((entry) => [entry._id, entry.count])),
      };
    } catch (error) {
      logger.warn('Report list lookup failed; using in-memory log', { error: error.message });
    }
  }

  const filtered = memoryReports
    .filter((record) => status === 'all' || record.reportStatus === status)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const counts = memoryReports.reduce((map, record) => {
    map[record.reportStatus] = (map[record.reportStatus] || 0) + 1;
    return map;
  }, {});

  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize).map((record) => serialize(record, record.user)),
    total: filtered.length,
    page,
    pageSize,
    counts,
  };
}

export async function getReportById(reportId) {
  if (isDbReady() && mongoose.isValidObjectId(reportId)) {
    try {
      const doc = await Report.findById(reportId).populate('userId', 'email name').lean();
      if (doc) return serialize(doc);
    } catch (error) {
      logger.warn('Report lookup failed; using in-memory log', { error: error.message });
    }
  }

  const record = memoryReports.find((entry) => String(entry.id) === String(reportId));
  return record ? serialize(record, record.user) : null;
}

export async function updateReport(reportId, { status, adminNotes = null }) {
  const resolvedAt = ['resolved', 'dismissed'].includes(status) ? new Date() : null;

  if (isDbReady() && mongoose.isValidObjectId(reportId)) {
    try {
      const doc = await Report.findByIdAndUpdate(
        reportId,
        { reportStatus: status, ...(adminNotes !== null ? { adminNotes } : {}), resolvedAt },
        { new: true },
      )
        .populate('userId', 'email name')
        .lean();
      if (doc) return serialize(doc);
    } catch (error) {
      logger.warn('Report update failed; using in-memory log', { error: error.message });
    }
  }

  const record = memoryReports.find((entry) => String(entry.id) === String(reportId));
  if (!record) return null;
  record.reportStatus = status;
  if (adminNotes !== null) record.adminNotes = adminNotes;
  record.resolvedAt = resolvedAt;
  record.updatedAt = new Date();
  return serialize(record, record.user);
}

/** Test/reset hook so suites do not leak state across cases. */
export function clearMemoryReports() {
  memoryReports.length = 0;
  memorySequence = 0;
}
