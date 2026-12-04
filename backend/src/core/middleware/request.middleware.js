import session from 'express-session';
import MongoStore from 'connect-mongo';
import { randomUUID } from 'node:crypto';
import { config } from '../config/backend.config.js';
import { logger } from '../logger/logger.service.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;

/**
 * Attaches a request id for logs and error envelopes. A well-formed inbound
 * `X-Request-Id` is honoured so a trace can cross services; anything else is
 * replaced to prevent header injection.
 */
export function attachRequestId(req, res, next) {
  const inbound = req.get('x-request-id');
  req.id = REQUEST_ID_PATTERN.test(inbound || '') ? inbound : randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

/**
 * Adds the request id (and `success: false`) to error JSON emitted directly by
 * route handlers, so every error response shares the same envelope without
 * rewriting each handler.
 */
export function attachResponseMetadata(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      if (!('requestId' in body)) body.requestId = req.id;
      if (res.statusCode >= 400 && !('success' in body)) body.success = false;
    }
    return originalJson(body);
  };
  next();
}

/**
 * Creates Express session middleware (TRD §10.3).
 * Uses MongoStore in production; development uses MemoryStore so the mock-first
 * app keeps working when Atlas is unreachable (connect-mongo would otherwise
 * fail every request with querySrv errors).
 */
export function createSessionMiddleware() {
  const mongoUri = config.mongoUri;
  const isProd = config.isProduction;

  const sessionOptions = {
    name: 'fdc.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: true, // true for guest session initialization
    cookie: {
      httpOnly: true,
      secure: isProd, // true in production HTTPS
      sameSite: isProd ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days session lifetime
    },
  };

  if (isProd && mongoUri && !mongoUri.includes('<username>')) {
    sessionOptions.store = MongoStore.create({
      mongoUrl: mongoUri,
      collectionName: 'sessions',
      ttl: 7 * 24 * 60 * 60, // 7 days
      autoRemove: 'native',
    });
    logger.info('Session store initialized with MongoDB Atlas connect-mongo');
  } else {
    logger.info('Session store initialized with in-memory store (development)');
  }

  return session(sessionOptions);
}
