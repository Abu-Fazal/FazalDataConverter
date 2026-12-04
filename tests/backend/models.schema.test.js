import { describe, it, expect } from 'vitest';
import { User } from '../../backend/src/modules/auth/user.model.js';
import { ConversionJob } from '../../backend/src/modules/converter/conversion.model.js';
import { Admin } from '../../backend/src/modules/admin/admin.model.js';
import { FileRecord } from '../../backend/src/modules/storage/file.model.js';
import { Consent } from '../../backend/src/modules/converter/consent.model.js';
import { SecurityLog, SECURITY_LOG_RETENTION_SECONDS } from '../../backend/src/modules/admin/security-log.model.js';
import { AdminLog } from '../../backend/src/modules/admin/admin-audit.model.js';
import { Report } from '../../backend/src/modules/admin/report.model.js';

/**
 * P1.1 — Mongoose schema contract. No database connection required; these tests
 * assert collection names, enums, required paths and the TRD §9.5 indexes.
 */

const MODELS = [
  [User, 'users'],
  [Admin, 'admins'],
  [ConversionJob, 'conversions'],
  [FileRecord, 'files'],
  [Consent, 'consents'],
  [SecurityLog, 'securityLogs'],
  [AdminLog, 'adminLogs'],
  [Report, 'reports'],
];

function hasIndex(schema, keys, options = {}) {
  const wanted = JSON.stringify(keys);
  return schema.indexes().some(([fields, opts]) => {
    if (JSON.stringify(fields) !== wanted) return false;
    return Object.entries(options).every(([key, value]) => opts[key] === value);
  });
}

describe('model collection names match TRD §9.2', () => {
  it.each(MODELS)('%# maps to collection', (Model, collection) => {
    expect(Model.collection.collectionName).toBe(collection);
  });
});

describe('users schema', () => {
  const schema = User.schema;

  it('requires email and name', () => {
    expect(schema.path('email').isRequired).toBe(true);
    expect(schema.path('name').isRequired).toBe(true);
  });

  it('has unique indexes on googleId and email', () => {
    expect(hasIndex(schema, { googleId: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(schema, { email: 1 }, { unique: true })).toBe(true);
  });

  it('limits status to active/suspended/deleted', () => {
    expect(schema.path('status').enumValues).toEqual(['active', 'suspended', 'deleted']);
  });

  it('has the admin listing compound index', () => {
    expect(hasIndex(schema, { status: 1, createdAt: -1 })).toBe(true);
  });

  it('tracks timestamps', () => {
    expect(schema.path('createdAt')).toBeDefined();
    expect(schema.path('updatedAt')).toBeDefined();
  });
});

describe('admins schema', () => {
  const schema = Admin.schema;

  it('has a unique email and hides the password hash by default', () => {
    expect(hasIndex(schema, { email: 1 }, { unique: true })).toBe(true);
    expect(schema.path('passwordHash').options.select).toBe(false);
    expect(schema.path('passwordHash').isRequired).toBe(true);
  });
});

describe('conversions schema', () => {
  const schema = ConversionJob.schema;

  it('limits status values', () => {
    expect(schema.path('status').enumValues).toEqual([
      'pending',
      'processing',
      'completed',
      'failed',
      'cancelled',
    ]);
  });

  it('has history and admin query indexes', () => {
    expect(hasIndex(schema, { userId: 1, createdAt: -1 })).toBe(true);
    expect(hasIndex(schema, { createdAt: -1 })).toBe(true);
  });
});

describe('files schema', () => {
  const schema = FileRecord.schema;

  it('limits role and lifecycle status', () => {
    expect(schema.path('role').enumValues).toEqual(['original', 'output']);
    expect(schema.path('status').enumValues).toEqual([
      'pending',
      'stored',
      'delete_pending',
      'deleted',
      'failed',
    ]);
  });

  it('has a unique R2 key and owner indexes', () => {
    expect(hasIndex(schema, { r2Key: 1 }, { unique: true })).toBe(true);
    expect(hasIndex(schema, { userId: 1, createdAt: -1 })).toBe(true);
  });
});

describe('consents schema', () => {
  const schema = Consent.schema;

  it('requires version and acceptance time', () => {
    expect(schema.path('consentVersion').isRequired).toBe(true);
    expect(schema.path('acceptedAt').isRequired).toBe(true);
  });

  it('indexes owner, version and time', () => {
    expect(hasIndex(schema, { userId: 1 })).toBe(true);
    expect(hasIndex(schema, { consentVersion: 1 })).toBe(true);
    expect(hasIndex(schema, { acceptedAt: 1 })).toBe(true);
  });
});

describe('securityLogs schema', () => {
  const schema = SecurityLog.schema;

  it('applies a one-year TTL on timestamp', () => {
    expect(hasIndex(schema, { timestamp: 1 }, { expireAfterSeconds: SECURITY_LOG_RETENTION_SECONDS })).toBe(true);
    expect(SECURITY_LOG_RETENTION_SECONDS).toBe(365 * 24 * 60 * 60);
  });

  it('indexes event type with time', () => {
    expect(hasIndex(schema, { eventType: 1, timestamp: -1 })).toBe(true);
  });
});

describe('adminLogs schema', () => {
  const schema = AdminLog.schema;

  it('requires an action type and indexes audit queries', () => {
    expect(schema.path('actionType').isRequired).toBe(true);
    expect(hasIndex(schema, { adminId: 1 })).toBe(true);
    expect(hasIndex(schema, { timestamp: -1 })).toBe(true);
    expect(hasIndex(schema, { actionType: 1, timestamp: -1 })).toBe(true);
  });
});

describe('reports schema', () => {
  const schema = Report.schema;

  it('requires subject and message', () => {
    expect(schema.path('subject').isRequired).toBe(true);
    expect(schema.path('message').isRequired).toBe(true);
  });

  it('limits report status', () => {
    expect(schema.path('reportStatus').enumValues).toEqual([
      'open',
      'in_review',
      'resolved',
      'dismissed',
    ]);
  });

  it('indexes status with time for the admin inbox', () => {
    expect(hasIndex(schema, { reportStatus: 1, createdAt: -1 })).toBe(true);
  });
});
