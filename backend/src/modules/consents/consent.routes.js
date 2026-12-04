import express from 'express';
import { z } from 'zod';
import {
  acceptConsent,
  getConsentStatus,
  listConsentHistory,
} from './consent.service.js';

const router = express.Router();

const acceptSchema = z.object({
  version: z.string().trim().min(1).max(20),
});

/**
 * Consent API (TRD §10.7.D). Identity is the authenticated account when
 * present, otherwise the guest session; history is limited to that identity.
 */

router.get('/current', async (req, res) => {
  const status = await getConsentStatus(req);
  res.status(200).json({ success: true, data: status });
});

router.get('/history', async (req, res) => {
  const history = await listConsentHistory(req);
  res.status(200).json({ success: true, data: history });
});

router.post('/accept', async (req, res) => {
  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_CONSENT_VERSION',
      message: 'A policy version is required.',
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }

  const result = await acceptConsent(req, parsed.data.version);
  if (result.stale) {
    return res.status(409).json({
      error: 'CONSENT_VERSION_MISMATCH',
      message: 'The policy has been updated. Review and accept the current version.',
      currentVersion: result.currentVersion,
    });
  }

  res.status(201).json({ success: true, data: result.consent });
});

export default router;
