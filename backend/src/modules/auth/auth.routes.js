import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { findByEmail, findById, upsertGoogleUser } from './user.repository.js';
import { config } from '../../core/config/backend.config.js';
import { adminStore, LOCKOUT_THRESHOLD } from '../admin/adminStore.js';
import { logger } from '../../core/logger/logger.service.js';
import { establishUserSession } from './auth.service.js';
import { clientIp, createOAuthState, sanitizeReturnTo } from './auth.utils.js';
import {
  buildGoogleAuthUrl,
  createOAuthClient,
  googleRedirectUri,
  isGoogleOAuthConfigured,
} from './google-auth.service.js';

function mockAuthAllowed() {
  return config.env !== 'production';
}

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

/**
 * Returns 'suspended' | 'deleted' | null for a known registered email.
 * The database is the source of truth when connected; the in-memory registry is
 * only a fallback for offline dev/tests.
 */
async function blockedAccountStatus(email) {
  if (mongoose.connection.readyState === 1) {
    const user = await findByEmail(email);
    if (user?.status && user.status !== 'active') return user.status;
  }

  const account = adminStore.findByEmail(email);
  if (account?.status === 'suspended' || account?.status === 'deleted') {
    return account.status;
  }
  return null;
}

async function findOrCreateGoogleUser(payload) {
  if (mongoose.connection.readyState !== 1) {
    // Offline dev mode: no DB connection, skip buffering and use a session-only user
    return {
      _id: 'mock_mongo_user_id',
      email: payload.email,
      name: payload.name,
      avatarUrl: payload.picture,
      role: 'registered',
    };
  }

  const isNew = !(await findByEmail(payload.email));
  const user = await upsertGoogleUser({
    googleId: payload.sub,
    email: payload.email,
    name: payload.name,
    avatarUrl: payload.picture,
  });
  if (isNew) {
    logger.info('New registered user created via Google OAuth', { email: user.email });
  }
  return user;
}

function frontendLoginLocation(params = {}) {
  const base = `${config.frontendUrl.replace(/\/+$/, '')}/login`;
  const query = new URLSearchParams(params).toString();
  return query ? `${base}?${query}` : base;
}

/**
 * POST /api/auth/google
 * Verifies the Google ID Token credential sent from the frontend sign-in button (PRD §3.3).
 */
router.post('/google', async (req, res) => {
  if (adminStore.isMaintenanceMode()) {
    const settings = adminStore.getSettings();
    return res.status(503).json({
      error: 'MAINTENANCE_MODE',
      message: settings.maintenanceMessage,
    });
  }

  const { credential } = req.body;

  if (!credential) {
    return res.status(400).json({ error: 'MISSING_CREDENTIAL', message: 'Google credential token is required' });
  }

  try {
    let payload = null;

    // Mock auth is a development/testing convenience only. Production must
    // configure a real Google client so no stranger can obtain a session.
    if (!process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID.includes('your_google_client_id')) {
      if (!mockAuthAllowed()) {
        return res.status(503).json({
          error: 'AUTH_NOT_CONFIGURED',
          message: 'Google sign-in is not configured for this deployment.',
        });
      }
      logger.info('Simulated Google OAuth authentication in development mode');
      payload = {
        sub: 'mock_google_id_123456789',
        email: 'user@fazaldataconverter.com',
        name: 'Demo Registered User',
        picture: 'https://ui-avatars.com/api/?name=Demo+User',
      };
    } else {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    }

    if (!payload || !payload.email) {
      return res.status(401).json({ error: 'INVALID_TOKEN', message: 'Failed to verify Google identity' });
    }

    // Suspended or deleted accounts are refused before any session is created (PRD §8.2).
    const blocked = await blockedAccountStatus(payload.email);
    if (blocked === 'suspended') {
      return res.status(403).json({
        error: 'ACCOUNT_SUSPENDED',
        message: 'This account has been suspended by the administrator.',
      });
    }
    if (blocked === 'deleted') {
      return res.status(403).json({
        error: 'ACCOUNT_DELETED',
        message: 'This account has been permanently removed.',
      });
    }

    const user = await findOrCreateGoogleUser(payload);

    // MongoDB is the user directory when connected; the mirror only keeps the
    // offline/mock mode (no database) usable.
    if (mongoose.connection.readyState !== 1) {
      adminStore.upsertRegisteredUser({
        id: user._id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      });
    }

    establishUserSession(req, user);

    res.status(200).json({
      success: true,
      user: req.session.user,
    });
  } catch (error) {
    logger.error('Google OAuth error', { error: error.message });
    res.status(401).json({ error: 'AUTH_FAILED', message: 'Google authentication failed' });
  }
});

/**
 * GET /api/auth/google
 * Starts the server-side Google OAuth 2.0 redirect flow (production sign-in).
 * The browser is sent to Google and returns to /api/auth/google/callback.
 */
router.get('/google', (req, res) => {
  if (adminStore.isMaintenanceMode()) {
    return res.redirect(frontendLoginLocation({ auth_error: 'maintenance' }));
  }

  if (!isGoogleOAuthConfigured()) {
    return res.redirect(frontendLoginLocation({ auth_error: 'not_configured' }));
  }

  const state = createOAuthState();
  req.session.oauthState = state;
  req.session.oauthReturnTo = sanitizeReturnTo(req.query.returnTo);

  const client = createOAuthClient(googleRedirectUri(req));
  return res.redirect(buildGoogleAuthUrl(client, state));
});

/**
 * GET /api/auth/google/callback
 * Validates the OAuth state, exchanges the authorization code, verifies the
 * returned ID token, and hands the browser back to the frontend with a session.
 */
router.get('/google/callback', async (req, res) => {
  if (req.query.error) {
    return res.redirect(frontendLoginLocation({ auth_error: 'access_denied' }));
  }

  const { code, state } = req.query;
  const expectedState = req.session.oauthState;

  if (!code || !state || !expectedState || String(state) !== String(expectedState)) {
    delete req.session.oauthState;
    return res.redirect(frontendLoginLocation({ auth_error: 'invalid_state' }));
  }

  const returnTo = sanitizeReturnTo(req.session.oauthReturnTo);
  delete req.session.oauthState;
  delete req.session.oauthReturnTo;

  if (adminStore.isMaintenanceMode()) {
    return res.redirect(frontendLoginLocation({ auth_error: 'maintenance' }));
  }

  try {
    const client = createOAuthClient(googleRedirectUri(req));
    const { tokens } = await client.getToken(String(code));

    if (!tokens?.id_token) {
      throw new Error('Google did not return an ID token');
    }

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();

    if (!payload?.email) {
      throw new Error('Google identity has no email');
    }

    const blocked = await blockedAccountStatus(payload.email);
    if (blocked) {
      return res.redirect(frontendLoginLocation({ auth_error: `account_${blocked}` }));
    }

    const user = await findOrCreateGoogleUser(payload);

    if (mongoose.connection.readyState !== 1) {
      adminStore.upsertRegisteredUser({
        id: user._id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      });
    }

    establishUserSession(req, user);

    return res.redirect(frontendLoginLocation({ auth: 'success', returnTo }));
  } catch (error) {
    logger.error('Google OAuth callback failed', { error: error.message });
    return res.redirect(frontendLoginLocation({ auth_error: 'auth_failed' }));
  }
});

/**
 * POST /api/auth/admin/login
 * Email/password login for the single Admin account (PRD §3.5, §3.6; TRD §10.7).
 * In local development without configured credentials the flow is simulated,
 * matching the mock Google flow above.
 */
router.post('/admin/login', async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200),
  }).safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_CREDENTIALS',
      message: 'A valid admin email and password are required.',
    });
  }

  const { email, password } = parsed.data;
  const configuredEmail = process.env.ADMIN_EMAIL;
  const configuredHash = process.env.ADMIN_PASSWORD_HASH;
  const isMock = !configuredEmail || !configuredHash;

  if (isMock && !mockAuthAllowed()) {
    return res.status(503).json({
      error: 'ADMIN_AUTH_NOT_CONFIGURED',
      message: 'Admin sign-in is not configured for this deployment.',
    });
  }

  const sourceIp = clientIp(req);
  const userAgent = req.headers['user-agent'] || 'unknown';

  // Lockout is shared with the admin console so the countdown screen can show it.
  const lockout = adminStore.getAdminLockoutStatus();
  if (lockout.locked) {
    adminStore.registerAdminLoginBlocked({ email, sourceIp });
    const remainingMinutes = Math.max(1, Math.ceil(lockout.remainingSeconds / 60));
    return res.status(423).json({
      error: 'ACCOUNT_LOCKED',
      message: `Too many failed login attempts. Try again in ${remainingMinutes} minute${remainingMinutes === 1 ? '' : 's'}.`,
      retryAfterMinutes: remainingMinutes,
      retryAfterSeconds: lockout.remainingSeconds,
      lockout,
    });
  }

  if (!isMock) {
    const emailMatches = email.toLowerCase() === configuredEmail.toLowerCase();
    const passwordMatches = emailMatches && await bcrypt.compare(password, configuredHash);

    if (!passwordMatches) {
      const next = adminStore.registerAdminFailure({ email, sourceIp, userAgent });
      logger.warn('Admin login failed', {
        email,
        failedAttempts: next.failedAttempts,
        locked: next.locked,
      });

      if (next.locked) {
        return res.status(423).json({
          error: 'ACCOUNT_LOCKED',
          message: 'Too many failed login attempts. Try again in 15 minutes.',
          retryAfterMinutes: 15,
          retryAfterSeconds: next.remainingSeconds,
          lockout: next,
        });
      }
      return res.status(401).json({
        error: 'INVALID_CREDENTIALS',
        message: 'Incorrect admin email or password.',
        remainingAttempts: Math.max(0, LOCKOUT_THRESHOLD - next.failedAttempts),
      });
    }
  } else {
    logger.info('Simulated admin authentication in development mode');
  }

  adminStore.registerAdminSuccess({
    email: isMock ? email : configuredEmail,
    sourceIp,
    userAgent,
  });

  const adminUser = {
    id: 'mock_admin_id',
    email: isMock ? email : configuredEmail,
    name: 'Administrator',
    avatarUrl: '',
    role: 'admin',
  };

  req.session.user = adminUser;
  establishUserSession(req, adminUser);
  return res.status(200).json({ success: true, user: adminUser });
});

/**
 * GET /api/auth/admin/lockout-status
 * Public lockout state for the admin recovery countdown (PRD §3.6).
 * Never reveals credentials or the configured admin email.
 */
router.get('/admin/lockout-status', (req, res) => {
  res.status(200).json({
    success: true,
    ...adminStore.getAdminLockoutStatus(),
  });
});

/**
 * POST /api/auth/admin/recovery
 * Password recovery request. Responses are always generic so the identity of
 * the sole admin account is never disclosed (PRD §3.6).
 */
router.post('/admin/recovery', (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254) }).safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_REQUEST',
      message: 'A valid email address is required.',
    });
  }

  adminStore.registerRecoveryRequest({
    email: parsed.data.email,
    sourceIp: clientIp(req),
  });

  res.status(200).json({
    success: true,
    message: 'If this email is registered, a single-use recovery link valid for 15 minutes has been sent.',
    expiresInMinutes: 15,
  });
});

/**
 * GET /api/auth/me
 * Returns currently logged-in user or guest session context.
 * Suspended or deleted accounts lose their session immediately.
 */
router.get('/me', async (req, res) => {
  if (req.session && req.session.user) {
    const sessionUser = req.session.user;

    if (sessionUser.role === 'registered') {
      let account = null;
      if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(sessionUser.id)) {
        try {
          const stored = await findById(sessionUser.id).lean();
          account = stored
            ? { status: stored.status, suspendedReason: stored.suspendedReason || null }
            : null;
        } catch {
          account = null;
        }
      } else {
        account = adminStore.findByInternalId(sessionUser.id);
      }

      if (account && account.status !== 'active') {
        req.session.destroy(() => {});
        res.clearCookie('fdc.sid');
        return res.status(200).json({
          authenticated: false,
          blocked: {
            status: account.status,
            reason: account.suspendedReason || null,
          },
          user: {
            role: 'guest',
            sessionId: 'guest_transient',
          },
        });
      }
    }

    return res.status(200).json({
      authenticated: true,
      user: sessionUser,
    });
  }

  res.status(200).json({
    authenticated: false,
    user: {
      role: 'guest',
      sessionId: req.sessionID || 'guest_transient',
    },
  });
});

/**
 * POST /api/auth/logout
 * Destroys active user session.
 */
router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      logger.error('Logout error', { error: err.message });
      return res.status(500).json({ error: 'LOGOUT_FAILED', message: 'Could not destroy session' });
    }
    res.clearCookie('fdc.sid');
    res.status(200).json({ success: true, message: 'Logged out successfully' });
  });
});

export default router;
