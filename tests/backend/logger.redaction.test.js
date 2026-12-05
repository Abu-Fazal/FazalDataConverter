import { describe, expect, it } from 'vitest';
import {
  formatLogEntry,
  redactMeta,
  redactString,
} from '../../backend/src/core/logger/logger.service.js';

describe('log redaction (P0.3)', () => {
  it('replaces values under secret-looking keys at any depth', () => {
    const redacted = redactMeta({
      requestId: 'req-1',
      password: 'plain-text',
      nested: {
        accessKeyId: 'AKIA-EXAMPLE',
        clientSecret: 'shh',
        safe: 'visible',
        list: [{ token: 'abc' }, { note: 'keep' }],
      },
    });

    expect(redacted.requestId).toBe('req-1');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.nested.accessKeyId).toBe('[REDACTED]');
    expect(redacted.nested.clientSecret).toBe('[REDACTED]');
    expect(redacted.nested.safe).toBe('visible');
    expect(redacted.nested.list[0].token).toBe('[REDACTED]');
    expect(redacted.nested.list[1].note).toBe('keep');
  });

  it('does not throw on circular metadata', () => {
    const meta = { name: 'root' };
    meta.self = meta;

    const redacted = redactMeta(meta);

    expect(redacted.name).toBe('root');
    expect(redacted.self).toBe('[Circular]');
  });

  it('keeps boolean flags under secret-looking keys readable', () => {
    const redacted = redactMeta({
      hasToken: true,
      hasSession: false,
      session: 'raw-session-value',
      sessionId: 'raw-session-id',
    });

    expect(redacted.hasToken).toBe(true);
    expect(redacted.hasSession).toBe(false);
    expect(redacted.session).toBe('[REDACTED]');
    expect(redacted.sessionId).toBe('[REDACTED]');
  });

  it('redacts PII and secret keys introduced by P9.2 (emails, dsn, api key, otp)', () => {
    const redacted = redactMeta({
      email: 'user@example.com',
      actorEmail: 'admin@example.com',
      recipientEmail: 'to@example.com',
      sentryDsn: 'https://key@sentry.io/1',
      apiKey: 'sk-live',
      otp: '123456',
      note: 'keep',
    });

    expect(redacted.email).toBe('[REDACTED]');
    expect(redacted.actorEmail).toBe('[REDACTED]');
    expect(redacted.recipientEmail).toBe('[REDACTED]');
    expect(redacted.sentryDsn).toBe('[REDACTED]');
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect(redacted.otp).toBe('[REDACTED]');
    expect(redacted.note).toBe('keep');
  });

  it('scrubs credentials embedded in strings', () => {
    expect(redactString('mongodb+srv://user:pass@cluster.example.net/db')).toBe(
      'mongodb+srv://[REDACTED]@cluster.example.net/db',
    );
    expect(redactString('https://app.example.com/admin/reset?token=abc123&next=1')).toBe(
      'https://app.example.com/admin/reset?token=[REDACTED]&next=1',
    );
    expect(redactString('Authorization: Bearer abc.def-123')).toBe(
      'Authorization: Bearer [REDACTED]',
    );
    expect(
      redactString(
        'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      ),
    ).toBe('[REDACTED]');
    expect(redactString('plain text stays')).toBe('plain text stays');
  });

  it('applies string scrubbing to metadata values and the message', () => {
    const redacted = redactMeta({ mongoUri: 'mongodb://u:p@localhost:27017/db' });
    expect(redacted.mongoUri).toBe('mongodb://[REDACTED]@localhost:27017/db');

    const payload = JSON.parse(
      formatLogEntry('info', 'Database connect failed for mongodb://u:p@host/db', {
        recipientEmail: 'user@example.com',
      }),
    );

    expect(payload.level).toBe('info');
    expect(payload.message).toBe('Database connect failed for mongodb://[REDACTED]@host/db');
    expect(payload.recipientEmail).toBe('[REDACTED]');
    expect(typeof payload.timestamp).toBe('string');
  });
});
