import { User } from './user.model.js';

/**
 * User persistence layer (P1.2). Single place that reads/writes the `users`
 * collection so auth, admin and account code do not talk to the model directly.
 */

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

function identityQuery({ googleId, email }) {
  const clauses = [];
  if (googleId) clauses.push({ googleId });
  if (email) clauses.push({ email: normalizeEmail(email) });
  return clauses.length === 1 ? clauses[0] : { $or: clauses };
}

export function serializeUser(user) {
  if (!user) return null;
  const plain = typeof user.toObject === 'function' ? user.toObject() : user;
  return {
    id: String(plain._id ?? plain.id),
    googleId: plain.googleId ?? null,
    email: plain.email,
    name: plain.name,
    avatarUrl: plain.avatarUrl || '',
    role: plain.role || 'registered',
    provider: plain.provider || 'google',
    status: plain.status || 'active',
    storageUsageBytes: plain.storageUsageBytes ?? 0,
    lastLoginAt: plain.lastLoginAt ?? null,
    createdAt: plain.createdAt ?? null,
    updatedAt: plain.updatedAt ?? null,
  };
}

export function findById(id) {
  return User.findById(id);
}

export function findByEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return User.findOne({ email: normalized });
}

export function findByGoogleId(googleId) {
  if (!googleId) return null;
  return User.findOne({ googleId });
}

/**
 * Create or refresh a Registered User from a verified Google identity.
 * The `(googleId)` and `(email)` unique indexes guarantee no duplicates even
 * under concurrent first-logins.
 */
export async function upsertGoogleUser({ googleId, email, name, avatarUrl = '' }) {
  const normalizedEmail = normalizeEmail(email);
  if (!googleId || !normalizedEmail) {
    throw new Error('Google identity requires both googleId and email');
  }

  const now = new Date();
  const existing = await User.findOne(identityQuery({ googleId, email: normalizedEmail }));

  if (existing) {
    if (!existing.googleId) existing.googleId = googleId;
    if (name && existing.name !== name) existing.name = name;
    if (avatarUrl && existing.avatarUrl !== avatarUrl) existing.avatarUrl = avatarUrl;
    existing.lastLoginAt = now;
    return existing.save();
  }

  try {
    return await User.create({
      googleId,
      email: normalizedEmail,
      name: name || 'Registered User',
      avatarUrl,
      provider: 'google',
      role: 'registered',
      status: 'active',
      lastLoginAt: now,
    });
  } catch (error) {
    // Concurrent first-login: another request inserted first, reuse it.
    if (error?.code === 11000) {
      const winner = await User.findOne(identityQuery({ googleId, email: normalizedEmail }));
      if (winner) return winner;
    }
    throw error;
  }
}

export function updateStatus(id, status, { reason = null } = {}) {
  const now = new Date();
  const patch = { status };
  if (status === 'suspended') {
    patch.suspendedAt = now;
    patch.suspendedReason = reason || 'Administrative action';
  } else if (status === 'active') {
    patch.suspendedAt = null;
    patch.suspendedReason = null;
  } else if (status === 'deleted') {
    patch.deletedAt = now;
  }
  return User.findByIdAndUpdate(id, { $set: patch }, { new: true });
}

export function deleteById(id) {
  return User.deleteOne({ _id: id });
}
