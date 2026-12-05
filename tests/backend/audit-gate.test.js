import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { evaluateAudit, ghsaId } from '../../scripts/testing/audit-gate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');

function reportWith(vulnerabilities) {
  return { vulnerabilities };
}

describe('audit gate (P0.4)', () => {
  it('flags a new high advisory as introduced', () => {
    const report = reportWith({
      foo: {
        severity: 'high',
        via: [{ name: 'foo', severity: 'high', url: 'https://github.com/advisories/GHSA-abcd-1234-wxyz', title: 'x' }],
      },
    });

    const result = evaluateAudit(report, []);

    expect(result.introduced).toHaveLength(1);
    expect(result.introduced[0].id).toBe('GHSA-ABCD-1234-WXYZ');
    expect(result.known).toHaveLength(0);
  });

  it('treats a baseline advisory as known regardless of case', () => {
    const report = reportWith({
      foo: {
        severity: 'critical',
        via: [{ name: 'foo', severity: 'critical', url: 'https://github.com/advisories/GHSA-abcd-1234-wxyz', title: 'x' }],
      },
    });

    const result = evaluateAudit(report, ['ghsa-abcd-1234-wxyz']);

    expect(result.known).toHaveLength(1);
    expect(result.introduced).toHaveLength(0);
  });

  it('ignores a moderate advisory under a moderate package', () => {
    const report = reportWith({
      foo: {
        severity: 'moderate',
        via: [{ name: 'foo', severity: 'moderate', url: 'https://github.com/advisories/GHSA-abcd-1234-wxyz', title: 'x' }],
      },
    });

    expect(evaluateAudit(report, []).gated).toHaveLength(0);
  });

  it('gates a moderate advisory that rolls up under a high package', () => {
    const report = reportWith({
      foo: {
        severity: 'high',
        via: [{ name: 'foo', severity: 'moderate', url: 'https://github.com/advisories/GHSA-abcd-1234-wxyz', title: 'x' }],
      },
    });

    expect(evaluateAudit(report, []).introduced).toHaveLength(1);
  });

  it('ignores transitive string entries without a url', () => {
    const report = reportWith({
      foo: { severity: 'high', via: ['bar', 'baz'] },
    });

    expect(evaluateAudit(report, []).gated).toHaveLength(0);
  });

  it('normalises GHSA ids to uppercase', () => {
    expect(ghsaId('https://github.com/advisories/GHSA-4r6h-8v6p-xvw6')).toBe('GHSA-4R6H-8V6P-XVW6');
    expect(ghsaId('not-an-advisory')).toBeNull();
  });
});

describe('audit gate wiring', () => {
  it('CI runs the audit gate and the documented baseline exists', () => {
    const workflow = readFileSync(path.join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(workflow).toContain('node scripts/testing/audit-gate.js');
    expect(workflow).toContain('npm run test:coverage');
    expect(workflow).toContain('npm run build');

    const baseline = JSON.parse(
      readFileSync(path.join(repoRoot, 'scripts', 'testing', 'audit-baseline.json'), 'utf8')
    );
    const ids = Object.keys(baseline.advisories || {});
    expect(ids.length).toBeGreaterThanOrEqual(20);
    expect(ids.every((id) => /^GHSA-[A-Za-z0-9-]+$/.test(id))).toBe(true);
    expect(ids).toContain('GHSA-mrhx-c7xc-m3w5');
  });
});
