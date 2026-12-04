import {
  createReport as persistReport,
  getReportById,
  listReports as listAllReports,
  listReportsForUser,
  updateReport as persistUpdate,
} from './report.repository.js';

/**
 * Reports (PRD §8.4, TRD §9.3.8, §10.7.E). Users submit issues; the Admin
 * console lists them and updates `reportStatus` with optional notes.
 */

export async function submitReport(req, { subject, message }) {
  const sessionUser = req.session?.user || null;
  return persistReport({
    userId: req.userId,
    user: sessionUser
      ? { id: String(sessionUser.id ?? ''), email: sessionUser.email || null, name: sessionUser.name || null }
      : null,
    subject,
    message,
  });
}

export async function getUserReports(req) {
  return listReportsForUser(req.userId);
}

export async function getAdminReports(filters) {
  return listAllReports(filters);
}

export async function getAdminReport(reportId) {
  return getReportById(reportId);
}

export async function setReportStatus(reportId, updates) {
  return persistUpdate(reportId, updates);
}
