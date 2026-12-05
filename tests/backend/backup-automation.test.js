import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../helpers/paths.js';

const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'mongodb-backup.yml');
const RUNBOOK = path.join(ROOT, 'docs', 'runbooks', 'backup-restore.md');

const REQUIRED_SECRETS = [
  'MONGODB_URI_BACKUP',
  'R2_BACKUP_ACCOUNT_ID',
  'R2_BACKUP_BUCKET',
  'R2_BACKUP_ACCESS_KEY_ID',
  'R2_BACKUP_SECRET_ACCESS_KEY',
  'BACKUP_ENCRYPTION_PASSPHRASE',
];

describe('backup automation (P9.4 / PD-02)', () => {
  it('ships a nightly scheduled and manually triggerable workflow', () => {
    expect(existsSync(WORKFLOW)).toBe(true);
    const workflow = readFileSync(WORKFLOW, 'utf8');

    expect(workflow).toContain("cron: '0 2 * * *'");
    expect(workflow).toContain('workflow_dispatch');
    expect(workflow).toContain('concurrency:');
  });

  it('dumps a gzip archive, encrypts AES-256, and verifies the round-trip', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');

    expect(workflow).toContain('mongodump');
    expect(workflow).toContain('mongo:8');
    expect(workflow).toContain('--archive');
    expect(workflow).toContain('--gzip');
    expect(workflow).toContain('gpg --batch --yes --symmetric');
    expect(workflow).toContain('--cipher-algo AES256');
    // Decrypt + gzip check catches a corrupt or wrong-passphrase archive before upload.
    expect(workflow).toContain('gpg --batch --yes --decrypt');
  });

  it('uploads to R2 and verifies the remote object size', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');

    expect(workflow).toContain('aws s3 cp');
    expect(workflow).toContain('s3://$BACKUP_BUCKET/$object');
    expect(workflow).toContain('head-object');
    expect(workflow).toContain('ContentLength');
    expect(workflow).toContain('--endpoint-url "$R2_ENDPOINT"');
  });

  it('prunes backup objects beyond the 30-day retention window', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');

    expect(workflow).toMatch(/retention_days:[\s\S]*default: '30'/);
    expect(workflow).toContain('BACKUP_RETENTION_DAYS');
    expect(workflow).toContain('list-objects-v2');
    expect(workflow).toContain('delete-object');
    expect(workflow).toContain('days days ago');
  });

  it('keeps credentials in repository secrets and never hardcodes a URI', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');

    for (const secret of REQUIRED_SECRETS) {
      expect(workflow).toContain(`secrets.${secret}`);
    }
    expect(workflow).not.toMatch(/mongodb(\+srv)?:\/\//);
    // `set -x` would echo secrets into the run log.
    expect(workflow).not.toContain('set -x');
  });

  it('documents the restore drill with RPO/RTO targets and a scratch database', () => {
    expect(existsSync(RUNBOOK)).toBe(true);
    const runbook = readFileSync(RUNBOOK, 'utf8');

    expect(runbook).toContain('RPO');
    expect(runbook).toContain('24 hours');
    expect(runbook).toContain('RTO');
    expect(runbook).toContain('4 hours');
    expect(runbook).toContain('30 days');
    expect(runbook).toContain('--dryRun');
    expect(runbook).toContain('--nsFrom');
    expect(runbook).toContain('--nsTo');
    expect(runbook).toContain('fazaldataconverter_restore_drill');
    expect(runbook).toContain('Never restore over the production database');
    expect(runbook).toContain('passphrase');
    for (const secret of REQUIRED_SECRETS) {
      expect(runbook).toContain(secret);
    }
  });
});
