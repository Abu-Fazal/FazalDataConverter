import { rateLimit } from 'express-rate-limit';
import { config } from '../config/backend.config.js';
import { adminStore } from '../../modules/admin/adminStore.js';

/**
 * Endpoint-based rate limiting (TRD §10.11, §12.5).
 * Separate limits protect auth, upload and conversion endpoints, while a
 * general limiter caps overall API traffic. Abuse events are written to the
 * security log with the limiter name, source IP and retry window.
 */

const MINUTE = 60 * 1000;

export const RATE_LIMITS = Object.freeze({
  // Brute-force / sign-in attempts, keyed per IP.
  auth: { windowMs: 15 * MINUTE, max: 10 },
  // File uploads, keyed per account (or session/IP for guests).
  upload: { windowMs: 15 * MINUTE, max: 30 },
  // Job creation, retries and synchronous conversions.
  conversion: { windowMs: 15 * MINUTE, max: 60 },
  // Safety net for all /api traffic (status polling is ~50 req/min).
  general: { windowMs: 15 * MINUTE, max: 1800 },
});

const LIMITER_LABELS = Object.freeze({
  auth: 'AUTH_RATE_LIMITED',
  upload: 'UPLOAD_RATE_LIMITED',
  conversion: 'CONVERSION_RATE_LIMITED',
  general: 'API_RATE_LIMITED',
});

function actorLabel(req) {
  if (req.userRole === 'admin') return 'Sole Admin';
  if (req.userId) return 'Registered User';
  return 'Guest';
}

// Account-level keys keep one user from consuming another user's budget on
// shared NAT/proxy IPs; guests and pre-auth calls fall back to the IP.
function limiterKey(req) {
  if (req.userId) return `user:${req.userId}`;
  return `ip:${req.ip}`;
}

export function createRateLimiter({
  name = 'general',
  windowMs,
  max,
  enabled = config.rateLimitEnabled,
  keyGenerator = limiterKey,
} = {}) {
  const preset = RATE_LIMITS[name] || {};
  const limit = max ?? preset.max ?? 300;
  const window = windowMs ?? preset.windowMs ?? 15 * MINUTE;

  return rateLimit({
    windowMs: window,
    max: limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator,
    skip: (req) => !enabled || req.method === 'OPTIONS',
    handler: (req, res) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(window / 1000));
      const totalHits = req.rateLimit?.totalHits ?? limit + 1;

      try {
        adminStore.recordSecurityEvent({
          eventType: LIMITER_LABELS[name] || 'RATE_LIMIT_EXCEEDED',
          actor: actorLabel(req),
          sourceIp: req.ip,
          failedCount: totalHits,
          outcome: 'Blocked (Rate Limit)',
          metadata: {
            limiter: name,
            method: req.method,
            path: req.originalUrl,
            limit,
            windowMs: window,
            retryAfterSeconds,
            userAgent: req.headers['user-agent'] || 'unknown',
          },
        });
      } catch {
        // Rate limiting must still answer 429 if the audit trail is unavailable.
      }

      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many requests. Please wait and try again.',
        retryAfterSeconds,
      });
    },
  });
}

export const rateLimiters = Object.freeze({
  auth: createRateLimiter({ name: 'auth' }),
  upload: createRateLimiter({ name: 'upload' }),
  conversion: createRateLimiter({ name: 'conversion' }),
  general: createRateLimiter({ name: 'general' }),
});
