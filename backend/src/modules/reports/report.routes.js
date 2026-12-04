import express from 'express';
import { z } from 'zod';
import { requireAuth } from '../../core/middleware/authorization.middleware.js';
import { rateLimiters } from '../../core/middleware/rate-limit.middleware.js';
import { getUserReports, submitReport } from './report.service.js';

const router = express.Router();

const reportSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(5000),
});

/**
 * User-facing reports (TRD §10.7.E): submit an issue and read your own list.
 * The Admin console triages them via /api/admin/reports.
 */

router.get('/', requireAuth, async (req, res) => {
  const reports = await getUserReports(req);
  res.status(200).json({ success: true, data: reports });
});

router.post('/', requireAuth, rateLimiters.conversion, async (req, res) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_REPORT',
      message: 'Describe the issue with a subject and a message.',
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }

  const report = await submitReport(req, parsed.data);
  res.status(201).json({ success: true, data: report });
});

export default router;
