/**
 * P10.1 — Conversion performance benchmark (TRD §9.9).
 *
 * Measures the real server-side conversion functions on deterministic
 * workbooks sized at the TRD thresholds (10 MB ≤ 10 s, 50 MB ≤ 60 s).
 * Upload/download transport is excluded, matching TRD §9.9.3.
 *
 * Profiles:
 *   typical — representative business export (7 columns, long text); this is
 *             the judged profile compared against the TRD thresholds.
 *   stress  — dense worst case (11 fully-populated columns, ~1.3M cells at
 *             10 MB). Reported as informational headroom only.
 *   both    — run every selected size under both profiles.
 *
 * Usage:
 *   node scripts/testing/benchmark-conversions.mjs
 *   node scripts/testing/benchmark-conversions.mjs --profile=both --sizes=10,50
 *   node scripts/testing/benchmark-conversions.mjs --profile=stress --sizes=10 --runs=1 --warmup=0
 *   node scripts/testing/benchmark-conversions.mjs --generate-only --keep
 *   node scripts/testing/benchmark-conversions.mjs --reuse --sizes=10 --runs=5   # measure a settled fixture
 *   node --expose-gc scripts/testing/benchmark-conversions.mjs --keep
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { convertExcelToNormalJson } from '../../backend/src/modules/converter/excelToNormalJson.js';
import { convertExcelToWorkbookJson } from '../../backend/src/modules/converter/excelToWorkbookJson.js';
import { writeJsonToFile } from '../../backend/src/modules/converter/streamingJson.js';
import { convertJsonToExcel } from '../../backend/src/modules/converter/jsonToExcel.js';
import { convertExcelToBson } from '../../backend/src/modules/converter/excelToBson.js';
import { convertBsonToExcel } from '../../backend/src/modules/converter/bsonToExcel.js';
import { verifyExcelToJson } from '../../backend/src/modules/output-verification/output-verification.service.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// exceljs lives under backend/node_modules; resolve it the way the backend does.
const requireFromBackend = createRequire(new URL('../../backend/package.json', import.meta.url));
const ExcelJS = requireFromBackend('exceljs');

const TARGETS_MS = { 10: 10_000, 50: 60_000 };

function parseArgs(argv) {
  const options = {
    sizes: [10, 50],
    runs: 3,
    warmup: 1,
    keep: false,
    out: null,
    generateOnly: false,
    reuse: false,
    profile: 'typical',
  };
  for (const arg of argv) {
    if (arg.startsWith('--sizes=')) {
      options.sizes = arg
        .slice('--sizes='.length)
        .split(',')
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isFinite(value) && value > 0);
    } else if (arg.startsWith('--runs=')) {
      options.runs = Math.max(1, Number.parseInt(arg.slice('--runs='.length), 10) || 1);
    } else if (arg.startsWith('--warmup=')) {
      options.warmup = Math.max(0, Number.parseInt(arg.slice('--warmup='.length), 10) || 0);
    } else if (arg === '--keep') {
      options.keep = true;
    } else if (arg === '--generate-only') {
      options.generateOnly = true;
    } else if (arg === '--reuse') {
      // Measure against a fixture that already exists (e.g. pre-generated, so
      // filesystem/cloud-sync activity is not part of the timing window).
      options.reuse = true;
    } else if (arg.startsWith('--out=')) {
      options.out = arg.slice('--out='.length);
    } else if (arg.startsWith('--profile=')) {
      options.profile = arg.slice('--profile='.length);
    }
  }
  return options;
}

function mulberry32(seed) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = ['Aisha', 'Bilal', 'Chen', 'Diego', 'Ema', 'Fatima', 'Gul', 'Hassan', 'Iqra', 'Jamal', 'Kiran', 'Laila'];
const LAST_NAMES = ['Khan', 'Ahmed', 'Malik', 'Raza', 'Shah', 'Yousaf', 'Ali', 'Hussain', 'Noor', 'Siddiqui'];
const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Peshawar', 'Quetta', 'Multan', 'Faisalabad', 'Sialkot'];
const STATUSES = ['active', 'pending', 'archived', 'review'];

// Dense numeric/export stress worksheet: every cell populated, ~1.3M cells at 10 MB.
const STRESS_HEADERS = ['Record ID', 'Full Name', 'Email', 'Amount', 'Quantity', 'Date', 'Status', 'City', 'Notes', 'Code', 'Active'];

function makeStressRow(random, index) {
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
  const city = CITIES[Math.floor(random() * CITIES.length)];
  const amount = Math.round(random() * 950_000) / 100;
  const quantity = 1 + Math.floor(random() * 500);
  const dayOffset = index % 2200;
  return [
    index,
    `${first} ${last}`,
    `user${index}@example${index % 997}.com`,
    amount,
    quantity,
    new Date(Date.UTC(2019, 0, 1) + dayOffset * 86_400_000),
    STATUSES[index % STATUSES.length],
    city,
    `Record ${index} for ${first} ${last} in ${city}: quarterly reconciliation entry with reference ${index.toString(36).toUpperCase()}.`,
    `C${(index * 2654435761 % 0xffffff).toString(16).padStart(6, '0').toUpperCase()}`,
    index % 3 !== 0,
  ];
}

// Representative business export: wider text cells, fewer rows per megabyte.
const TYPICAL_HEADERS = ['Invoice ID', 'Customer', 'Email', 'Amount', 'Invoice Date', 'Status', 'Description'];

function makeTypicalRow(random, index) {
  const first = FIRST_NAMES[index % FIRST_NAMES.length];
  const last = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
  const city = CITIES[Math.floor(random() * CITIES.length)];
  const amount = Math.round(random() * 950_000) / 100;
  const dayOffset = index % 1500;
  return [
    `INV-${String(index).padStart(7, '0')}`,
    `${first} ${last}`,
    `billing${index}@example${index % 389}.com`,
    amount,
    new Date(Date.UTC(2020, 0, 1) + dayOffset * 86_400_000),
    STATUSES[index % STATUSES.length],
    `Monthly statement for ${first} ${last} in ${city}; payment terms net 30, batch reference ${index.toString(36).toUpperCase()}, reconciled by the finance team against the ledger.`,
  ];
}

const PROFILES = {
  typical: { headers: TYPICAL_HEADERS, makeRow: makeTypicalRow, judged: true },
  stress: { headers: STRESS_HEADERS, makeRow: makeStressRow, judged: false },
};

async function writeWorkbook(filePath, rowCount, profile) {
  const random = mulberry32(42);
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: filePath,
    useSharedStrings: false,
    useStyles: false,
  });
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow(profile.headers).commit();
  for (let index = 0; index < rowCount; index += 1) {
    sheet.addRow(profile.makeRow(random, index + 1)).commit();
  }
  await workbook.commit();
  return fs.statSync(filePath).size;
}

async function generateFixture(targetBytes, filePath, profile) {
  // XLSX is a zip: size is only known after commit, so calibrate with a small
  // probe workbook then write the final fixture in a single pass.
  const probePath = `${filePath}.probe.xlsx`;
  const probeRows = 2000;
  const probeSize = await writeWorkbook(probePath, probeRows, profile);
  await fsp.rm(probePath, { force: true });

  const bytesPerRow = probeSize / probeRows;
  let rows = Math.max(probeRows, Math.ceil((targetBytes * 1.02) / bytesPerRow));
  let size = await writeWorkbook(filePath, rows, profile);

  if (size < targetBytes) {
    rows = Math.ceil((rows * targetBytes) / size * 1.01);
    size = await writeWorkbook(filePath, rows, profile);
  }
  return { rows, bytes: size };
}

async function measure(operation, fn, { runs, warmup }) {
  for (let i = 0; i < warmup; i += 1) await fn();
  const samples = [];
  const rssDeltas = [];
  for (let i = 0; i < runs; i += 1) {
    if (global.gc) global.gc();
    const rssBefore = process.memoryUsage().rss;
    const started = performance.now();
    await fn();
    samples.push(performance.now() - started);
    if (global.gc) global.gc();
    rssDeltas.push(process.memoryUsage().rss - rssBefore);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return {
    operation,
    runs: samples.length,
    samplesMs: samples.map((value) => Math.round(value)),
    minMs: Math.round(sorted[0]),
    maxMs: Math.round(sorted[sorted.length - 1]),
    medianMs: Math.round(median),
    rssDeltaMb: Math.round(
      rssDeltas.reduce((sum, value) => sum + value, 0) / Math.max(rssDeltas.length, 1) / 1024 / 1024,
    ),
  };
}

function resolveProfiles(selection) {
  if (selection === 'both') return ['typical', 'stress'];
  if (PROFILES[selection]) return [selection];
  throw new Error(`Unknown --profile="${selection}". Use typical, stress, or both.`);
}

/**
 * Full six-operation matrix for the judged `typical` profile. The stress profile
 * only measures the primary conversion for worst-case headroom. At the largest
 * size only the two read/build directions run: they are the TRD §7.20 target,
 * and the write/BSON/verify directions use in-memory builders whose footprint
 * on a ~870k-row 50 MB fixture would exceed a low-end machine's heap.
 */
function buildOperations({ sizeMb, judged, fixturePath, paths, normalJson }) {
  const operations = [
    ['excel→normal-json', async () => {
      const converted = convertExcelToNormalJson(fixturePath);
      JSON.stringify(converted);
      return converted;
    }],
  ];
  if (!judged) return operations;

  operations.push(['excel→workbook-json', async () => {
    const converted = convertExcelToWorkbookJson(fixturePath, 'bench.xlsx');
    await writeJsonToFile(converted, paths.workbookJsonPath);
    return converted;
  }]);

  if (sizeMb <= 10) {
    operations.push(['normal-json→excel', async () => {
      await convertJsonToExcel(normalJson.data, paths.fromJsonPath);
    }]);
    operations.push(['excel→bson', async () => {
      await convertExcelToBson(fixturePath, paths.bsonPath);
    }]);
    operations.push(['bson→excel', async () => {
      await convertBsonToExcel(paths.bsonPath, paths.fromBsonPath);
    }]);
    operations.push(['excel→normal-json+verify', async () => {
      const converted = convertExcelToNormalJson(fixturePath);
      await verifyExcelToJson({
        sourceFilePath: fixturePath,
        mode: 'normal',
        converted,
        originalName: path.basename(fixturePath),
      });
    }]);
  }
  return operations;
}

function markdown(report) {
  const lines = [];
  lines.push('| Fixture | Operation | Median | Min | Max | Δ RSS | Runs |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const entry of report.measurements) {
    if (entry.error) {
      lines.push(`| ${entry.fixture} | ${entry.operation} | failed | — | — | — | — |`);
      continue;
    }
    lines.push(
      `| ${entry.fixture} | ${entry.operation} | ${entry.medianMs} ms | ${entry.minMs} ms | ${entry.maxMs} ms | ${entry.rssDeltaMb} MB | ${entry.runs} |`,
    );
  }
  lines.push('');
  lines.push('| Fixture | Profile | File size | Rows | Target | Result |');
  lines.push('|---|---|---|---|---|---|');
  for (const fixture of report.fixtures) {
    const target = TARGETS_MS[fixture.sizeMb];
    const primary = report.measurements.find(
      (entry) => entry.fixture === fixture.label && entry.operation === 'excel→normal-json',
    );
    let result;
    if (primary?.error) {
      result = `failed — ${primary.error}`;
    } else if (fixture.judged) {
      result = `${primary.medianMs} ms — ${primary.medianMs <= target ? 'PASS' : 'FAIL'}`;
    } else {
      result = `${primary.medianMs} ms — informational`;
    }
    const targetText = fixture.judged ? `≤ ${target / 1000} s` : `${target / 1000} s (ref)`;
    const rowsText = Number.isFinite(fixture.rows) ? fixture.rows : '—';
    lines.push(
      `| ${fixture.label} | ${fixture.profile} | ${(fixture.bytes / 1024 / 1024).toFixed(1)} MB | ${rowsText} | ${targetText} | ${result} |`,
    );
  }
  return lines.join('\n');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  // NOTE: this project lives in a OneDrive-synced folder, so fixture writes can
  // briefly compete with cloud sync for CPU/disk. Timings here are indicative of
  // a low-end reference machine; validate the TRD SLA on production hardware.
  const workDir = path.join(ROOT, 'tests', '.tmp-bench');
  if (options.reuse) {
    await fsp.mkdir(workDir, { recursive: true });
  } else {
    await fsp.rm(workDir, { recursive: true, force: true });
    await fsp.mkdir(workDir, { recursive: true });
  }

  const profiles = resolveProfiles(options.profile);

  const report = {
    generatedAt: new Date().toISOString(),
    options: {
      profiles,
      sizes: options.sizes,
      runs: options.runs,
      warmup: options.warmup,
      targetsMs: TARGETS_MS,
    },
    environment: {
      node: process.version,
      platform: `${os.platform()} ${os.release()} (${os.arch()})`,
      cpu: os.cpus()[0]?.model || 'unknown',
      cpuCount: os.cpus().length,
      totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
      exceljs: requireFromBackend('exceljs/package.json').version,
    },
    fixtures: [],
    measurements: [],
  };

  for (const sizeMb of options.sizes) {
    for (const profileName of profiles) {
      const profile = PROFILES[profileName];
      const targetBytes = sizeMb * 1024 * 1024;
      const label = `${sizeMb}MB-${profileName}`;
      const fixturePath = path.join(workDir, `bench-${sizeMb}mb-${profileName}.xlsx`);

      let rows;
      let bytes;
      let generateMs = 0;
      if (options.reuse && fs.existsSync(fixturePath)) {
        bytes = fs.statSync(fixturePath).size;
        rows = null;
        console.log(`Reusing ${label} fixture — ${(bytes / 1024 / 1024).toFixed(1)} MB on disk`);
      } else {
        process.stdout.write(`Generating ${label} fixture (target ${sizeMb} MB)... `);
        const started = performance.now();
        ({ rows, bytes } = await generateFixture(targetBytes, fixturePath, profile));
        generateMs = Math.round(performance.now() - started);
        console.log(`done — ${(bytes / 1024 / 1024).toFixed(1)} MB / ${rows} rows in ${generateMs} ms`);
      }
      report.fixtures.push({ label, profile: profileName, judged: profile.judged, sizeMb, bytes, rows, generateMs });
      if (options.generateOnly) continue;

      // Pre-compute the Normal JSON once so JSON→Excel is measured without a read.
      const paths = {
        jsonPath: path.join(workDir, `bench-${sizeMb}mb-${profileName}.normal.json`),
        workbookJsonPath: path.join(workDir, `bench-${sizeMb}mb-${profileName}.workbook.json`),
        bsonPath: path.join(workDir, `bench-${sizeMb}mb-${profileName}.bson`),
        fromBsonPath: path.join(workDir, `bench-${sizeMb}mb-${profileName}.from-bson.xlsx`),
        fromJsonPath: path.join(workDir, `bench-${sizeMb}mb-${profileName}.from-json.xlsx`),
      };
      // Pre-compute the Normal JSON once so JSON→Excel is measured without a read.
      const normalJson = sizeMb <= 10 ? convertExcelToNormalJson(fixturePath) : null;

      const operations = buildOperations({
        sizeMb,
        judged: profile.judged,
        fixturePath,
        paths,
        normalJson,
      });

      for (const [operation, fn] of operations) {
        process.stdout.write(`  ${operation} ... `);
        try {
          const result = await measure(operation, fn, options);
          report.measurements.push({ fixture: label, profile: profileName, ...result });
          console.log(`median ${result.medianMs} ms`);
        } catch (error) {
          report.measurements.push({
            fixture: label,
            profile: profileName,
            operation,
            error: `${error.code || error.name}: ${error.message}`,
          });
          console.log(`FAILED — ${error.code || error.name}: ${error.message}`);
        }
      }

      // Keep one converted payload on disk for the record when --keep is used.
      if (options.keep && normalJson) {
        await fsp.writeFile(paths.jsonPath, JSON.stringify(normalJson));
      }
    }
  }

  const judgedFixtures = report.fixtures.filter((fixture) => fixture.judged);
  report.overallPass = options.generateOnly
    ? null
    : judgedFixtures.length > 0 && judgedFixtures.every((fixture) => {
        const primary = report.measurements.find(
          (entry) => entry.fixture === fixture.label && entry.operation === 'excel→normal-json',
        );
        return !primary?.error && primary.medianMs <= TARGETS_MS[fixture.sizeMb];
      });

  if (!options.generateOnly) console.log(`\n${markdown(report)}`);

  const outPath = path.resolve(ROOT, options.out || 'docs/performance-benchmark.json');
  await fsp.writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nResults written to ${path.relative(ROOT, outPath)}`);

  if (!options.keep) {
    await fsp.rm(workDir, { recursive: true, force: true });
  } else {
    console.log(`Fixtures kept in ${path.relative(ROOT, workDir)}`);
  }

  if (!report.overallPass) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
