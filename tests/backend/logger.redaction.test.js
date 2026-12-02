import { describe, expect, it } from 'vitest';
import { redactMeta } from '../../backend/src/core/logger/logger.service.js';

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
});
