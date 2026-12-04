import { logger } from '../logger/logger.service.js';
import { jobManager } from '../queue/queue.manager.js';
import { findRecordedByJobId } from '../../modules/history/conversion.repository.js';

/**
 * Server-Side Ownership Validation Middleware (PRD §3.1-3.4, §9.2; TRD §4.3, §9.3, §12.4)
 *
 * Ensures every protected request is scoped to the authenticated user's own resources
 * via `userId`, unless the caller is the Admin (metadata-only access).
 *
 * 1. 'guest'   : unauthenticated visitor (req.userId = null) — transient scope only
 * 2. 'registered' : Google-authenticated user — may only access own userId-scoped resources
 * 3. 'admin'   : single admin — bypasses ownership (metadata access only)
 */

/**
 * Attaches the authenticated session user's identity to the request.
 *
 * req.userId             : String | null   (null for guests)
 * req.userRole           : 'guest' | 'registered' | 'admin'
 * req.isAuthenticated    : boolean
 */
export function identifyUser(req, res, next) {
  const user = req.session?.user;

  if (user) {
    req.userId = String(user.id);
    req.userRole = user.role || 'registered';
    req.isAuthenticated = true;

    // Keeps the multi-device session list fresh without writing to MongoStore
    // on every single request.
    if (!req.session.sid) req.session.sid = req.sessionID;
    const lastSeen = req.session.lastSeenAt ? new Date(req.session.lastSeenAt).getTime() : 0;
    if (!lastSeen || Date.now() - lastSeen > 60 * 1000) {
      req.session.lastSeenAt = new Date().toISOString();
    }
  } else {
    req.userId = null;
    req.userRole = 'guest';
    req.isAuthenticated = false;
  }

  next();
}

/**
 * Factory: enforces that the requesting user owns the target resource.
 *
 * - 401 if the caller is not authenticated
 * - Admin bypass (admin sees metadata only; never file contents)
 * - 400 if the resource owner identifier cannot be resolved
 * - 403 if resolved ownerId !== req.userId
 *
 * getOwnerId(req) must return the resource-owning user's id (string) or null.
 * Example: (req) => req.body.userId  or  (req) => req.params.userId
 */
export function requireOwnership(getOwnerId) {
  return (req, res, next) => {
    if (!req.isAuthenticated) {
      return res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Authentication required to access this resource.',
      });
    }

    if (req.userRole === 'admin') {
      return next();
    }

    const ownerId = getOwnerId(req);

    if (ownerId == null) {
      return res.status(400).json({
        error: 'MISSING_OWNER',
        message: 'Resource owner identifier is required.',
      });
    }

    if (String(ownerId) !== req.userId) {
      logger.warn('Ownership validation failed', {
        userId: req.userId,
        resourceOwnerId: ownerId,
        path: req.originalUrl,
      });

      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'You do not have permission to access this resource.',
      });
    }

    next();
  };
}

/**
 * Administrators may review conversion metadata but never file contents
 * (PRD §8.2, P6.1). Apply before ownership checks on content routes.
 */
export function denyAdminFileContent(req, res, next) {
  if (req.userRole === 'admin') {
    return res.status(403).json({
      error: 'ADMIN_METADATA_ONLY',
      message: 'Administrators can review conversion metadata but not file contents.',
    });
  }
  next();
}

/**
 * Ownership guard for conversion jobs (jobManager) with a durable fallback.
 *
 * - 404 if neither a live job nor a stored conversion exists
 * - Admin bypass
 * - Guest jobs (job.userId === null) are only accessible to guest sessions
 * - Registered users may only access their own jobs
 *
 * After a restart the in-memory job is gone, so ownership is checked against
 * the recorded conversion; the matched document is attached as
 * `req.recordedConversion`.
 */
export async function requireJobOwnership(req, res, next) {
  const { jobId } = req.params;

  if (!jobId) {
    return res.status(400).json({
      error: 'MISSING_JOB_ID',
      message: 'jobId is required.',
    });
  }

  const job = jobManager.getJob(jobId);

  if (job) {
    req.job = job;

    if (req.userRole === 'admin') {
      return next();
    }

    const jobOwnerId = job.userId == null ? null : String(job.userId);

    if (jobOwnerId === null) {
      // Guest-owned transient job: only the guest session that created it may
      // access it, so one visitor can never read another visitor's file.
      const sameSession = Boolean(job.sessionId)
        && String(job.sessionId) === String(req.sessionID || '');
      if (req.isAuthenticated || !sameSession) {
        return res.status(403).json({
          error: 'FORBIDDEN',
          message: 'You do not have permission to access this job.',
        });
      }
      return next();
    }

    if (!req.isAuthenticated || String(jobOwnerId) !== req.userId) {
      logger.warn('Job ownership validation failed', {
        userId: req.userId,
        jobId,
        jobOwnerId,
      });

      return res.status(403).json({
        error: 'FORBIDDEN',
        message: 'You do not have permission to access this job.',
      });
    }

    return next();
  }

  let recorded = null;
  try {
    recorded = await findRecordedByJobId(jobId);
  } catch (error) {
    logger.warn('Recorded job lookup failed', { jobId, error: error.message });
  }

  if (!recorded) {
    return res.status(404).json({
      error: 'JOB_NOT_FOUND',
      message: `No job found with ID: ${jobId}`,
    });
  }

  req.job = null;
  req.recordedConversion = recorded;

  if (req.userRole === 'admin') {
    return next();
  }

  const recordedOwnerId = recorded.userId == null ? null : String(recorded.userId);
  if (!req.isAuthenticated || recordedOwnerId === null || recordedOwnerId !== req.userId) {
    logger.warn('Recorded job ownership validation failed', {
      userId: req.userId,
      jobId,
      jobOwnerId: recordedOwnerId,
    });

    return res.status(403).json({
      error: 'FORBIDDEN',
      message: 'You do not have permission to access this job.',
    });
  }

  return next();
}