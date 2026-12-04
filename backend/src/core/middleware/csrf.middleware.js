import crypto from 'node:crypto';
import { logger } from '../logger/logger.service.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN_HEADER = 'x-csrf-token';
const TOKEN_BYTES = 32;

/** Creates (or returns) the per-session CSRF token. */
export function issueCsrfToken(req) {
  if (!req.session) return null;
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(TOKEN_BYTES).toString('hex');
  }
  return req.session.csrfToken;
}

function tokensMatch(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Browser origin from Origin, falling back to the Referer's origin. */
function requestOrigin(req) {
  const origin = req.get('origin');
  if (origin) return origin;
  const referer = req.get('referer');
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF protection for state-changing requests (TRD §10.5).
 *
 * Two layers:
 *  1. Origin/Referer allow-list — any browser request that advertises a
 *     foreign origin is rejected, independent of tokens.
 *  2. Double-submit token — the session-issued `csrfToken` must be echoed in
 *     `X-CSRF-Token`. Enabled in production and development; tests enable it
 *     explicitly through the factory so existing API suites stay token-free.
 */
export function createCsrfProtection({ allowedOrigins = [], enabled = true } = {}) {
  const allowlist = new Set(allowedOrigins.filter(Boolean));

  return function csrfProtection(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();

    const origin = requestOrigin(req);
    if (origin && !allowlist.has(origin)) {
      logger.warn('CSRF origin rejected', {
        origin,
        method: req.method,
        path: req.originalUrl,
        ip: req.ip,
      });
      return res.status(403).json({
        error: 'CSRF_ORIGIN_REJECTED',
        message: 'The request origin is not allowed.',
      });
    }

    if (!enabled) return next();

    const expected = req.session?.csrfToken;
    const provided = req.get(TOKEN_HEADER);
    if (!tokensMatch(expected, provided)) {
      logger.warn('CSRF token rejected', {
        method: req.method,
        path: req.originalUrl,
        hasSession: Boolean(req.session),
        hasToken: Boolean(provided),
        ip: req.ip,
      });
      return res.status(403).json({
        error: 'CSRF_TOKEN_INVALID',
        message: 'A valid CSRF token is required for this request.',
      });
    }

    return next();
  };
}

export const CSRF_TOKEN_HEADER = 'X-CSRF-Token';
