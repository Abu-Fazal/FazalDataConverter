import { clientIp } from '../auth/auth.utils.js';
import { CURRENT_CONSENT_VERSION, CONSENT_POLICY_EFFECTIVE_DATE } from './consent.constants.js';
import {
  findLatestConsent,
  listConsents,
  recordConsent as persistConsent,
} from './consent.repository.js';

/** Identity used for consent records: account id for users, session id for guests. */
export function consentIdentity(req) {
  const userId = req.userId || (req.session?.user?.id != null ? String(req.session.user.id) : null);
  return { userId: userId ?? null, sessionId: req.sessionID ?? null };
}

function baseStatus() {
  return {
    currentVersion: CURRENT_CONSENT_VERSION,
    policyEffectiveDate: CONSENT_POLICY_EFFECTIVE_DATE,
  };
}

export async function getConsentStatus(req) {
  const latest = await findLatestConsent(consentIdentity(req));
  const accepted = latest?.consentVersion === CURRENT_CONSENT_VERSION;

  return {
    ...baseStatus(),
    accepted,
    required: !accepted,
    acceptedVersion: latest?.consentVersion ?? null,
    acceptedAt: latest?.acceptedAt ?? null,
  };
}

export async function acceptConsent(req, version) {
  if (version !== CURRENT_CONSENT_VERSION) {
    return { stale: true, currentVersion: CURRENT_CONSENT_VERSION };
  }

  const identity = consentIdentity(req);
  const record = await persistConsent({
    ...identity,
    consentVersion: version,
    ipAddress: clientIp(req),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
  });

  if (req.session) {
    req.session.consent = { version, acceptedAt: record.acceptedAt, userId: identity.userId };
  }

  return {
    stale: false,
    consent: {
      ...baseStatus(),
      accepted: true,
      acceptedVersion: record.consentVersion,
      acceptedAt: record.acceptedAt,
      recordId: record.id,
    },
  };
}

/**
 * Conversion gate (PRD §9.1). A request may only convert after accepting the
 * current policy version; the acceptance is persisted exactly once per
 * identity + version, so API clients that only send `consentAccepted` are
 * still recorded.
 */
export async function recordJobConsent(req, version) {
  if (version !== CURRENT_CONSENT_VERSION) {
    return { ok: false, currentVersion: CURRENT_CONSENT_VERSION };
  }

  const identity = consentIdentity(req);
  const record = await persistConsent({
    ...identity,
    consentVersion: version,
    ipAddress: clientIp(req),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 300) || null,
  });

  if (req.session) {
    req.session.consent = { version, acceptedAt: record.acceptedAt, userId: identity.userId };
  }

  return { ok: true, consent: record };
}

export async function listConsentHistory(req) {
  return listConsents(consentIdentity(req));
}
