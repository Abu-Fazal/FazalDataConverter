import { Consent } from '../converter/consent.model.js';
import { isDbReady, toObjectId } from '../history/conversion.repository.js';
import { logger } from '../../core/logger/logger.service.js';
import { CONSENT_HISTORY_LIMIT } from './consent.constants.js';

/**
 * Consent persistence (TRD §9.3.5). Registered users are stored in the
 * `consents` collection; guests and database-down periods use an in-memory
 * log so the first-conversion gate keeps working without Atlas.
 */

const MEMORY_LIMIT = 500;
const memoryConsents = [];

function identityMatches(record, { userId, sessionId }) {
  if (record.userId) return Boolean(userId) && String(record.userId) === String(userId);
  return Boolean(record.sessionId) && record.sessionId === sessionId;
}

function serialize(record) {
  return {
    id: String(record._id ?? record.id),
    userId: record.userId ? String(record.userId) : null,
    sessionId: record.sessionId ?? null,
    consentVersion: record.consentVersion,
    acceptedAt: record.acceptedAt ? new Date(record.acceptedAt).toISOString() : null,
    ipAddress: record.ipAddress ?? null,
    userAgent: record.userAgent ?? null,
  };
}

function pushMemory(record) {
  const duplicate = memoryConsents.find(
    (entry) => identityMatches(entry, record) && entry.consentVersion === record.consentVersion,
  );
  if (duplicate) return serialize(duplicate);

  memoryConsents.push(record);
  if (memoryConsents.length > MEMORY_LIMIT) memoryConsents.splice(0, memoryConsents.length - MEMORY_LIMIT);
  return serialize(record);
}

/** Latest acceptance for an identity, optionally filtered by policy version. */
export async function findLatestConsent({ userId, sessionId, consentVersion } = {}) {
  if (isDbReady() && toObjectId(userId)) {
    try {
      const query = { userId: toObjectId(userId) };
      if (consentVersion) query.consentVersion = consentVersion;
      const doc = await Consent.findOne(query).sort({ acceptedAt: -1 }).lean();
      if (doc) return serialize(doc);
    } catch (error) {
      logger.warn('Consent lookup failed; using in-memory log', { error: error.message });
    }
  }

  const matches = memoryConsents
    .filter((entry) => identityMatches(entry, { userId, sessionId }))
    .filter((entry) => !consentVersion || entry.consentVersion === consentVersion)
    .sort((a, b) => new Date(b.acceptedAt).getTime() - new Date(a.acceptedAt).getTime());

  return matches[0] ? serialize(matches[0]) : null;
}

/** Records an acceptance; repeating the same identity + version is idempotent. */
export async function recordConsent({
  userId = null,
  sessionId = null,
  consentVersion,
  ipAddress = null,
  userAgent = null,
}) {
  const existing = await findLatestConsent({ userId, sessionId, consentVersion });
  if (existing) return existing;

  const acceptedAt = new Date();

  if (isDbReady() && toObjectId(userId)) {
    try {
      const doc = await Consent.create({
        userId: toObjectId(userId),
        sessionId,
        consentVersion,
        acceptedAt,
        ipAddress,
        userAgent,
      });
      return serialize(doc);
    } catch (error) {
      logger.warn('Consent write failed; using in-memory log', { error: error.message });
    }
  }

  return pushMemory({ userId, sessionId, consentVersion, acceptedAt, ipAddress, userAgent });
}

export async function listConsents({ userId, sessionId, limit = CONSENT_HISTORY_LIMIT } = {}) {
  if (isDbReady() && toObjectId(userId)) {
    try {
      const docs = await Consent.find({ userId: toObjectId(userId) })
        .sort({ acceptedAt: -1 })
        .limit(limit)
        .lean();
      if (docs.length) return docs.map(serialize);
    } catch (error) {
      logger.warn('Consent history lookup failed; using in-memory log', { error: error.message });
    }
  }

  return memoryConsents
    .filter((entry) => identityMatches(entry, { userId, sessionId }))
    .sort((a, b) => new Date(b.acceptedAt).getTime() - new Date(a.acceptedAt).getTime())
    .slice(0, limit)
    .map(serialize);
}

/** Test/reset hook so suites do not leak state across cases. */
export function clearMemoryConsents() {
  memoryConsents.length = 0;
}
