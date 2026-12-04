import { clientIp, describeDevice } from './auth.utils.js';

/**
 * Binds the authenticated identity to the express-session and stamps the
 * metadata the multi-device session list reads back (PRD §3.7).
 */
export function establishUserSession(req, user) {
  const now = new Date().toISOString();

  req.session.user = {
    id: String(user.id ?? user._id),
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl || '',
    role: user.role || 'registered',
  };
  req.session.authenticatedAt = now;
  req.session.sid = req.sessionID;
  req.session.device = describeDevice(req.headers['user-agent'] || '');
  req.session.ip = clientIp(req);
  req.session.createdAt = req.session.createdAt || now;
  req.session.lastSeenAt = now;
}

// Guest uploads survive login so a file chosen before signing in can still be
// converted. The pre-login CSRF token and any other session state are dropped.
const CARRIED_SESSION_FIELDS = ['uploads'];

/**
 * Rotates the session id before attaching an identity (session fixation
 * defense, TRD §12.8). The old session record is destroyed by express-session.
 */
export function regenerateUserSession(req, user) {
  const carried = {};
  for (const field of CARRIED_SESSION_FIELDS) {
    const value = req.session?.[field];
    if (value !== undefined) carried[field] = value;
  }

  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        reject(error);
        return;
      }
      Object.assign(req.session, carried);
      establishUserSession(req, user);
      resolve(req.session);
    });
  });
}

function normalizeStoreSessions(result) {
  if (!result) return [];
  if (Array.isArray(result)) {
    return result
      .map((session) => [String(session?.sid || ''), session])
      .filter(([sid]) => Boolean(sid));
  }
  return Object.entries(result);
}

function readStoreSessions(store) {
  return new Promise((resolve) => {
    if (!store || typeof store.all !== 'function') {
      resolve([]);
      return;
    }
    try {
      store.all((error, sessions) => {
        resolve(error ? [] : normalizeStoreSessions(sessions));
      });
    } catch {
      resolve([]);
    }
  });
}

function destroySession(store, sid) {
  return new Promise((resolve, reject) => {
    store.destroy(sid, (error) => (error ? reject(error) : resolve()));
  });
}

function toSessionView(req, sid, session) {
  return {
    id: sid,
    shortId: sid.slice(0, 8),
    device: session.device || 'Unknown device',
    ip: session.ip || null,
    current: sid === req.sessionID,
    authenticatedAt: session.authenticatedAt || null,
    createdAt: session.createdAt || session.authenticatedAt || null,
    lastSeenAt: session.lastSeenAt || session.authenticatedAt || null,
  };
}

export async function listUserSessions(req) {
  const userId = req.userId || (req.session?.user?.id != null ? String(req.session.user.id) : null);
  if (!userId) return [];

  const entries = await readStoreSessions(req.sessionStore);
  const seen = new Set();
  const sessions = [];

  for (const [key, session] of entries) {
    if (!session?.user) continue;
    if (String(session.user.id) !== String(userId)) continue;

    const sid = String(session.sid || key || '');
    if (!sid || seen.has(sid)) continue;

    seen.add(sid);
    sessions.push(toSessionView(req, sid, session));
  }

  sessions.sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return new Date(b.lastSeenAt || 0).getTime() - new Date(a.lastSeenAt || 0).getTime();
  });

  return sessions;
}

export async function revokeSession(req, sid) {
  if (!sid || sid === req.sessionID) {
    const error = new Error('Cannot revoke the current session');
    error.code = 'CANNOT_REVOKE_CURRENT';
    throw error;
  }

  const owned = await listUserSessions(req);
  if (!owned.some((session) => session.id === sid)) {
    const error = new Error('Session not found');
    error.code = 'SESSION_NOT_FOUND';
    throw error;
  }

  await destroySession(req.sessionStore, sid);
  return { revoked: 1 };
}

export async function revokeOtherSessions(req) {
  const owned = await listUserSessions(req);
  const others = owned.filter((session) => !session.current);

  await Promise.all(others.map((session) => destroySession(req.sessionStore, session.id)));
  return { revoked: others.length };
}

/**
 * Destroys every stored session belonging to an account (PRD §3.3/§7.2,
 * TRD §11.4). Used by admin suspension so a blocked user is signed out on
 * every device immediately, not only on their next protected request.
 */
export async function revokeUserSessions(store, { userId = null, email = null } = {}) {
  if (!store) return { revoked: 0 };

  const normalizedEmail = email ? String(email).toLowerCase() : null;
  const entries = await readStoreSessions(store);
  const targets = entries.filter(([, session]) => {
    if (!session?.user) return false;
    if (userId && String(session.user.id) === String(userId)) return true;
    if (normalizedEmail && String(session.user.email || '').toLowerCase() === normalizedEmail) return true;
    return false;
  });

  await Promise.all(targets.map(([sid]) => destroySession(store, sid)));
  return { revoked: targets.length };
}