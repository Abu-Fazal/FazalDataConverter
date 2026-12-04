import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { requireAuth } from '../../core/middleware/authorization.middleware.js';
import { config } from '../../core/config/backend.config.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault, DEFAULT_QUOTA_BYTES } from '../storage/storage.service.js';
import { deleteFilesForUser } from '../storage/file.repository.js';
import { User } from '../auth/user.model.js';
import { deleteById as deleteUserById } from '../auth/user.repository.js';
import { deleteAllRecorded } from '../history/conversion.repository.js';
import { accountHistorySummary } from '../history/history.service.js';
import { MAX_SAVED_RECORDS } from '../history/history.constants.js';
import { describeDevice } from '../auth/auth.utils.js';
import {
  listUserSessions,
  revokeOtherSessions,
  revokeSession,
} from '../auth/auth.service.js';
import { logger } from '../../core/logger/logger.service.js';

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const REAUTH_WINDOW_MS = 5 * 60 * 1000;
const CONFIRMATION_PHRASE = 'DELETE MY ACCOUNT PERMANENTLY';

async function findDbUser(userId) {
  if (mongoose.connection.readyState !== 1 || !mongoose.isValidObjectId(userId)) return null;
  try {
    return await User.findById(userId);
  } catch (error) {
    logger.warn('Account profile lookup failed', { error: error.message });
    return null;
  }
}

/**
 * GET /api/account
 * Profile, current session, and storage usage for the signed-in registered user.
 */
router.get('/', requireAuth, async (req, res) => {
  const sessionUser = req.session.user;
  const dbUser = await findDbUser(sessionUser.id);
  const history = await accountHistorySummary(req.userId);
  const sessions = await listUserSessions(req);

  res.status(200).json({
    success: true,
    profile: {
      id: sessionUser.id,
      name: sessionUser.name || 'User',
      email: sessionUser.email || '',
      avatarUrl: sessionUser.avatarUrl || '',
      role: sessionUser.role || 'registered',
      provider: sessionUser.role === 'admin' ? 'password' : 'google',
      memberSince: dbUser?.createdAt?.toISOString?.() || null,
    },
    session: {
      id: String(req.sessionID || '').slice(0, 8),
      device: describeDevice(req.headers['user-agent'] || ''),
      authenticatedAt: req.session.authenticatedAt || null,
      reauthenticatedAt: req.session.reauthenticatedAt || null,
    },
    sessions,
    storage: {
      ...history.storage,
      quotaBytes: DEFAULT_QUOTA_BYTES,
      historyCount: history.historyCount,
      historyLimit: MAX_SAVED_RECORDS,
      completedCount: history.completedCount,
    },
  });
});

/**
 * GET /api/account/sessions
 * Every active device session owned by the signed-in user (PRD §3.7).
 */
router.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await listUserSessions(req);
  res.status(200).json({
    success: true,
    sessions,
    currentSessionId: req.sessionID,
    total: sessions.length,
  });
});

/**
 * DELETE /api/account/sessions/:sid
 * Revokes a single other-device session. The current session must be ended
 * through POST /api/auth/logout instead.
 */
router.delete('/sessions/:sid', requireAuth, async (req, res) => {
  const parsed = z.object({ sid: z.string().trim().min(8).max(256) }).safeParse(req.params);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_SESSION_ID', message: 'A valid session ID is required.' });
  }

  const sid = parsed.data.sid;

  try {
    await revokeSession(req, sid);
    return res.status(200).json({ success: true, message: 'Device session revoked.' });
  } catch (error) {
    if (error.code === 'CANNOT_REVOKE_CURRENT') {
      return res.status(400).json({
        error: 'CANNOT_REVOKE_CURRENT',
        message: 'Use sign out to end the current session.',
      });
    }
    if (error.code === 'SESSION_NOT_FOUND') {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Session not found.' });
    }
    logger.error('Session revocation failed', { error: error.message });
    return res.status(500).json({
      error: 'REVOKE_FAILED',
      message: 'The device session could not be revoked. Please retry.',
    });
  }
});

/**
 * POST /api/account/sessions/revoke-others
 * Signs out every device session except the current one.
 */
router.post('/sessions/revoke-others', requireAuth, async (req, res) => {
  try {
    const { revoked } = await revokeOtherSessions(req);
    return res.status(200).json({
      success: true,
      revoked,
      message: revoked > 0
        ? `${revoked} other device session${revoked === 1 ? '' : 's'} revoked.`
        : 'No other device sessions were active.',
    });
  } catch (error) {
    logger.error('Bulk session revocation failed', { error: error.message });
    return res.status(500).json({
      error: 'REVOKE_FAILED',
      message: 'Other device sessions could not be revoked. Please retry.',
    });
  }
});

/**
 * POST /api/account/sessions/revoke-all
 * Global logout (TRD §12.8): signs out every device session for the account,
 * including the current one, and clears the session cookie.
 */
router.post('/sessions/revoke-all', requireAuth, async (req, res) => {
  try {
    const { revoked } = await revokeOtherSessions(req);
    req.session.destroy((error) => {
      if (error) {
        logger.error('Global logout failed', { error: error.message });
        return res.status(500).json({
          error: 'LOGOUT_FAILED',
          message: 'Could not sign out of every device. Please retry.',
        });
      }
      res.clearCookie('fdc.sid');
      return res.status(200).json({
        success: true,
        revoked: revoked + 1,
        message: 'Signed out of every device.',
      });
    });
  } catch (error) {
    logger.error('Bulk session revocation failed', { error: error.message });
    return res.status(500).json({
      error: 'REVOKE_FAILED',
      message: 'Device sessions could not be revoked. Please retry.',
    });
  }
});

/**
 * POST /api/account/reauthenticate
 * Fresh Google verification required before self-deletion (PRD §7.6).
 */
router.post('/reauthenticate', requireAuth, async (req, res) => {
  if (req.session.user.role === 'admin') {
    return res.status(403).json({
      error: 'ADMIN_ACCOUNT',
      message: 'This endpoint is only available to registered user accounts.',
    });
  }

  const parsed = z.object({
    credential: z.string().max(4096).optional(),
  }).safeParse(req.body ?? {});

  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_REQUEST', message: 'Invalid re-authentication request.' });
  }

  const hasRealClient = process.env.GOOGLE_CLIENT_ID
    && !process.env.GOOGLE_CLIENT_ID.includes('your_google_client_id');

  if (hasRealClient) {
    if (!parsed.data.credential) {
      return res.status(400).json({
        error: 'GOOGLE_CREDENTIAL_REQUIRED',
        message: 'A fresh Google credential is required.',
      });
    }
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: parsed.data.credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      const payload = ticket.getPayload();
      if (!payload?.email || payload.email !== req.session.user.email) {
        return res.status(401).json({
          error: 'IDENTITY_MISMATCH',
          message: 'The Google account does not match this session.',
        });
      }
    } catch (error) {
      logger.warn('Account re-authentication failed', { error: error.message });
      return res.status(401).json({
        error: 'REAUTH_FAILED',
        message: 'Google re-authentication failed. Please try again.',
      });
    }
  } else {
    if (config.env === 'production') {
      return res.status(503).json({
        error: 'AUTH_NOT_CONFIGURED',
        message: 'Google re-authentication is not configured for this deployment.',
      });
    }
    logger.info('Simulated Google re-authentication in development mode');
  }

  req.session.reauthenticatedAt = new Date().toISOString();
  return res.status(200).json({
    success: true,
    verifiedAt: req.session.reauthenticatedAt,
  });
});

/**
 * DELETE /api/account
 * Permanently deletes the account, history, originals, and converted outputs
 * after fresh re-authentication and explicit phrase confirmation (PRD §7.6).
 */
router.delete('/', requireAuth, async (req, res) => {
  if (req.session.user.role === 'admin') {
    return res.status(403).json({
      error: 'ADMIN_ACCOUNT',
      message: 'Admin accounts cannot be self-deleted through this endpoint.',
    });
  }

  const parsed = z.object({
    confirmation: z.string().max(64),
    consent: z.literal(true),
  }).safeParse(req.body);

  if (!parsed.success || parsed.data.confirmation !== CONFIRMATION_PHRASE) {
    return res.status(400).json({
      error: 'CONFIRMATION_MISMATCH',
      message: `Type "${CONFIRMATION_PHRASE}" and confirm the deletion to continue.`,
    });
  }

  const verifiedAt = req.session.reauthenticatedAt
    ? new Date(req.session.reauthenticatedAt).getTime()
    : 0;
  if (!verifiedAt || Date.now() - verifiedAt > REAUTH_WINDOW_MS) {
    return res.status(403).json({
      error: 'REAUTH_REQUIRED',
      message: 'Re-authenticate with Google before deleting your account.',
    });
  }

  const userId = req.userId;
  const jobs = jobManager.listJobs(userId);

  for (const job of jobs.filter((entry) => ['pending', 'processing'].includes(entry.status))) {
    await jobManager.cancelJob(job.id);
  }
  jobManager.removeInactiveJobs(userId);
  await fileVault.purgeOwner(userId);

  if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(userId)) {
    try {
      await deleteAllRecorded(userId);
      await deleteFilesForUser(userId);
      await deleteUserById(userId);
    } catch (error) {
      logger.error('Account data deletion failed', { error: error.message });
      return res.status(500).json({
        error: 'DELETION_FAILED',
        message: 'Account deletion could not be completed. Please retry.',
      });
    }
  }

  logger.info('Registered user self-deleted account', { userId });

  // Other devices must not keep a usable session for a deleted account.
  try {
    await revokeOtherSessions(req);
  } catch (error) {
    logger.warn('Could not revoke other sessions during account deletion', { error: error.message });
  }

  req.session.destroy((error) => {
    if (error) {
      logger.error('Session destruction failed during account deletion', { error: error.message });
      return res.status(500).json({
        error: 'DELETION_FAILED',
        message: 'Account data was deleted but the session could not be closed.',
      });
    }
    res.clearCookie('fdc.sid');
    return res.status(200).json({
      success: true,
      message: 'Your account and all stored data have been permanently deleted.',
    });
  });
});

export default router;