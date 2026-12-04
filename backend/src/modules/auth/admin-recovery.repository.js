import crypto from 'node:crypto';
import { AdminRecoveryToken } from './admin-recovery.model.js';
import { AdminCredential } from './admin-credential.model.js';
import { isDbReady } from '../history/conversion.repository.js';
import { logger } from '../../core/logger/logger.service.js';

/**
 * Sole-admin password recovery state (PRD §3.5, TRD §11.10 as resolved by the
 * owner in favor of the PRD email flow). Tokens are single-use, valid for 15
 * minutes and stored only as SHA-256 hashes. A completed recovery persists the
 * new bcrypt hash in `adminCredentials`, which overrides the env hash at login.
 */

export const RECOVERY_TTL_MS = 15 * 60 * 1000;

const memoryTokens = [];
let memoryCredential = null;

export function hashRecoveryToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export async function createRecoveryToken({ email, sourceIp = null, ttlMs = RECOVERY_TTL_MS } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashRecoveryToken(token);
  const expiresAt = new Date(Date.now() + ttlMs);

  if (isDbReady()) {
    try {
      await AdminRecoveryToken.create({ tokenHash, email, sourceIp, expiresAt });
      return { token, expiresAt };
    } catch (error) {
      logger.warn('Recovery token write failed; using in-memory store', { error: error.message });
    }
  }

  memoryTokens.push({ tokenHash, email, sourceIp, expiresAt, consumedAt: null, createdAt: new Date() });
  if (memoryTokens.length > 100) memoryTokens.splice(0, memoryTokens.length - 100);
  return { token, expiresAt };
}

export async function consumeRecoveryToken(token) {
  const tokenHash = hashRecoveryToken(token);
  const now = new Date();

  if (isDbReady()) {
    try {
      const existing = await AdminRecoveryToken.findOne({ tokenHash }).lean();
      if (!existing) return { status: 'invalid' };
      if (existing.consumedAt) return { status: 'used' };
      if (new Date(existing.expiresAt) <= now) return { status: 'expired' };

      const claimed = await AdminRecoveryToken.findOneAndUpdate(
        { tokenHash, consumedAt: null, expiresAt: { $gt: now } },
        { $set: { consumedAt: now } },
        { new: true }
      ).lean();
      return claimed ? { status: 'ok', email: claimed.email } : { status: 'used' };
    } catch (error) {
      logger.warn('Recovery token lookup failed; using in-memory store', { error: error.message });
    }
  }

  const record = memoryTokens.find((entry) => entry.tokenHash === tokenHash);
  if (!record) return { status: 'invalid' };
  if (record.consumedAt) return { status: 'used' };
  if (record.expiresAt <= now) return { status: 'expired' };
  record.consumedAt = now;
  return { status: 'ok', email: record.email };
}

export async function getStoredAdminPasswordHash() {
  if (isDbReady()) {
    try {
      const record = await AdminCredential.findOne({ key: 'sole-admin' }).lean();
      return record?.passwordHash || null;
    } catch (error) {
      logger.warn('Admin credential lookup failed; using in-memory store', { error: error.message });
    }
  }
  return memoryCredential;
}

export async function setStoredAdminPasswordHash(passwordHash) {
  if (isDbReady()) {
    try {
      await AdminCredential.findOneAndUpdate(
        { key: 'sole-admin' },
        { $set: { passwordHash, updatedAt: new Date() } },
        { upsert: true, new: true }
      );
      return;
    } catch (error) {
      logger.warn('Admin credential write failed; using in-memory store', { error: error.message });
    }
  }
  memoryCredential = passwordHash;
}

/** Test/reset hook so suites do not leak recovery state across cases. */
export function clearMemoryAdminRecovery() {
  memoryTokens.length = 0;
  memoryCredential = null;
}
