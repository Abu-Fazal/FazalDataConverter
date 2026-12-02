import { describe, it, expect } from 'vitest';
import {
  normalizeEmail,
  serializeUser,
  findByEmail,
  findByGoogleId,
  upsertGoogleUser,
} from '../../backend/src/modules/auth/user.repository.js';

/**
 * P1.2 — User repository. Pure behaviour is tested here without a database;
 * the live Atlas round-trip (create, reload, unique email) is verified
 * separately against MONGODB_URI.
 */

describe('user repository helpers', () => {
  it('normalises emails to trimmed lowercase', () => {
    expect(normalizeEmail('  Foo@Example.COM ')).toBe('foo@example.com');
    expect(normalizeEmail(null)).toBe('');
  });

  it('serialises a user without leaking internals', () => {
    const view = serializeUser({
      _id: 'abc123',
      email: 'a@b.com',
      name: 'A',
      role: 'registered',
    });

    expect(view).toMatchObject({
      id: 'abc123',
      email: 'a@b.com',
      name: 'A',
      role: 'registered',
      status: 'active',
      provider: 'google',
      storageUsageBytes: 0,
    });
    expect(view).not.toHaveProperty('passwordHash');
  });

  it('returns null for missing users', () => {
    expect(serializeUser(null)).toBeNull();
  });

  it('does not query the database for blank identifiers', () => {
    expect(findByEmail('')).toBeNull();
    expect(findByGoogleId('')).toBeNull();
  });

  it('rejects an incomplete Google identity before touching the database', async () => {
    await expect(upsertGoogleUser({ googleId: 'x' })).rejects.toThrow(/googleId and email/i);
    await expect(upsertGoogleUser({ email: 'a@b.com' })).rejects.toThrow(/googleId and email/i);
  });
});
