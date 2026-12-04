// CI dependency-audit gate (Phase 9, P0.4).
// Runs `npm audit --json` and fails only on high/critical advisories that are
// not in scripts/testing/audit-baseline.json. The baseline documents accepted
// advisories together with their remediation plan, so a NEW high/critical
// vulnerability turns CI red while known, tracked ones do not block deploys.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const baselinePath = path.join(here, 'audit-baseline.json');

function readBaseline() {
  const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'));
  return new Set(Object.keys(parsed.advisories || {}).map((id) => id.toUpperCase()));
}

function runAudit() {
  try {
    // The command is a fixed literal, so using a shell here is safe and works
    // on Windows where npm is a .cmd shim Node refuses to spawn directly.
    return execSync('npm audit --json', {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    // `npm audit` exits non-zero whenever it finds any vulnerability but still
    // prints the JSON report to stdout.
    const stdout = error?.stdout?.toString?.() ?? '';
    if (!stdout.trim()) {
      throw new Error(`npm audit did not return a report: ${error?.message ?? 'unknown error'}`);
    }
    return stdout;
  }
}

export function ghsaId(url) {
  const match = /GHSA-[a-z0-9-]+/i.exec(url || '');
  return match ? match[0].toUpperCase() : null;
}

export function collectAdvisories(report) {
  const advisories = new Map();
  for (const vulnerability of Object.values(report.vulnerabilities || {})) {
    const parentGated = ['high', 'critical'].includes(vulnerability.severity);
    for (const via of vulnerability.via || []) {
      if (typeof via !== 'object' || via === null || !via.url) continue;
      const id = ghsaId(via.url);
      if (!id) continue;
      const gated = parentGated || ['high', 'critical'].includes(via.severity);
      const existing = advisories.get(id);
      advisories.set(id, {
        id,
        name: via.name || vulnerability.name || existing?.name || 'unknown',
        severity: existing?.severity ?? via.severity ?? vulnerability.severity ?? 'unknown',
        title: via.title || existing?.title || '',
        url: via.url,
        gated: gated || Boolean(existing?.gated),
      });
    }
  }
  return [...advisories.values()];
}

export function evaluateAudit(report, acceptedAdvisories = []) {
  const accepted = new Set(acceptedAdvisories.map((id) => id.toUpperCase()));
  const gated = collectAdvisories(report).filter((a) => a.gated);
  return {
    gated,
    known: gated.filter((a) => accepted.has(a.id)),
    introduced: gated.filter((a) => !accepted.has(a.id)),
  };
}

function main() {
  const accepted = readBaseline();
  const report = JSON.parse(runAudit());
  const { gated, known, introduced } = evaluateAudit(report, [...accepted]);

  console.log(`Audit gate: ${gated.length} high/critical advisories (${known.length} known, ${introduced.length} new).`);

  if (introduced.length > 0) {
    console.error('\nNew high/critical advisories are not in scripts/testing/audit-baseline.json:');
    for (const a of introduced) {
      console.error(`  [${a.severity}] ${a.id} ${a.name} - ${a.title || a.url}`);
    }
    console.error('\nFix the dependency, or add a documented entry with a remediation plan if it is accepted.');
    process.exit(1);
  }

  console.log('OK: no new high/critical advisories.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
