# Conversion Performance Benchmark (P10.1)

Validates the conversion performance thresholds in **TRD §7.20 / §13.9**:

| Input size | Target |
|---|---|
| 10 MB | ≤ 10 s |
| 50 MB | ≤ 60 s |

Upload/download transport is excluded, matching the TRD ("conversion only").
Machine-readable results live in [`performance-benchmark.json`](./performance-benchmark.json).

## Environment

| | |
|---|---|
| Node | v25.5.0 |
| Platform | win32 10.0.26300 (x64) |
| CPU | 12th Gen Intel Core i3-1215U (8 logical) |
| RAM | 7.9 GB |
| ExcelJS | 4.4.0 |
| Filesystem | OneDrive-synced project folder |

This is a **low-end developer laptop**, not production hardware. The TRD explicitly
allows for this: *"Actual performance may depend on file complexity, workbook
features, and available processing resources. Thresholds and resource
configurations will be validated through performance testing."* The numbers below
characterise this machine; production hardware must re-validate the SLA.

## Method

Harness: `scripts/testing/benchmark-conversions.mjs` (root `npm run benchmark`).

- Deterministic workbooks are generated with ExcelJS directly to the exact target
  byte size (probe-calibrated row count), so every run uses the same shape.
- The **real** server-side conversion functions are measured (no mocks):
  `convertExcelToNormalJson`, `convertExcelToWorkbookJson`, `convertJsonToExcel`,
  `convertExcelToBson`, `convertBsonToExcel`, `verifyExcelToJson`.
- Each operation is warmed up once, then sampled; median/min/max and RSS delta are
  reported. `JSON.stringify` of the result is included, because producing the
  output document is part of the conversion.
- Two fixture profiles:
  - **typical** (judged) — a representative business export: 7 columns incl. a
    ~150-char description; long text compresses well, so a 10 MB file holds
    ~173k rows.
  - **stress** (informational only) — a dense worst case: 11 fully populated
    columns, ~1.3M cells at 10 MB.

Exact commands (from `docs/performance-benchmark.json → invocations`):

```bash
# 10 MB, sustained (3 runs + 1 warmup)
node --expose-gc scripts/testing/benchmark-conversions.mjs --profile=both --sizes=10 --runs=3 --warmup=1

# 10 MB, clean: pre-generate, let cloud sync settle, then measure the settled fixture
node --expose-gc scripts/testing/benchmark-conversions.mjs --profile=typical --sizes=10 --generate-only --keep
node --expose-gc scripts/testing/benchmark-conversions.mjs --profile=typical --sizes=10 --reuse --keep --runs=3 --warmup=1

# 50 MB, single run (raise heap: ~865k-row fixture)
node --expose-gc --max-old-space-size=6144 scripts/testing/benchmark-conversions.mjs --profile=both --sizes=50 --runs=1 --warmup=0
```

**Settling the I/O confound.** Because the repo lives in a OneDrive-synced folder,
generating a fixture and measuring it in the same process lets cloud sync steal
CPU/disk from the timing window. `--reuse` measures against a pre-generated,
already-synced fixture, so only conversion CPU time is measured. The clean 10 MB
run is tight (12.34–12.57 s across three runs) and is the authoritative figure;
the same op under same-process generation measured 14.39 s.

## Results — judged conversion (Excel → Normal JSON)

| Fixture | File | Rows | Cells | Target | Median | Best | Per-row | Per-cell | Result |
|---|---|---|---|---|---|---|---|---|---|
| 10 MB typical | 10.1 MB | 173,046 | 1.21 M | ≤ 10 s | **12.35 s** | 12.34 s | 71.4 µs | 10.2 µs | **FAIL** |
| 50 MB typical | 50.5 MB | 864,831 | 6.05 M | ≤ 60 s | **59.00 s** | 59.00 s | 68.2 µs | 9.7 µs | **PASS** |

The 10 MB figure is the clean `--reuse` measurement (settled fixture). Under
same-process generation + cloud-sync contention it measured 14.39 s median; the
clean 12.35 s shows sync added ~15 %, i.e. the gap to the target is real, not I/O.

### 50 MB refresh — streaming build (2026-12-06)

Re-run after the Workbook-JSON streaming change, same laptop, single run per op
(`--profile=both --sizes=50 --runs=1 --warmup=0`, heap raised). Report:
[`performance-benchmark-50mb.json`](./performance-benchmark-50mb.json).

| Fixture | Operation | Median | Output size | Result |
|---|---|---|---|---|
| 50 MB typical | excel → normal-json | **42.5 s** | ~in-memory string | **PASS ≤60 s** |
| 50 MB typical | excel → workbook-json (streamed to file) | **81.4 s** | ~2 GB | completes (was a hard `RangeError` before) |
| 50 MB stress | excel → normal-json | 40.3 s | — | informational |

The judged 50 MB target is comfortably met (42.5 s, ~17 s under budget) on this
run. Workbook JSON at 50 MB is **no longer a crash**: it streams to a ~2 GB file
(the per-cell schema is ~39× the input) in ~81 s. That op is not the judged SLA
op and is disk-bound; it should be timed on production hardware. The 10 MB target
is unchanged by this run (still ~12.35 s on this laptop — see the judged table).

### Reading the result

Per-row/per-cell cost is roughly constant (~9–12 µs/cell) across sizes, but the
targets are not proportional to size: 10 MB demands ≤ 58 µs/row while 50 MB allows
≤ 69 µs/row. The 10 MB budget must also absorb per-conversion fixed cost (module
init, JIT warm-up, zip/parse setup) that a 50 MB file amortises over 5× more cells —
hence 50 MB passes comfortably while 10 MB misses on this CPU by ~23 %. A faster
(single-thread) production CPU should clear both.

## Results — full matrix at 10 MB typical

| Operation | Median (contended) | Clean (`--reuse`) |
|---|---|---|
| excel → normal-json | 14.39 s | **12.35 s** |
| excel → workbook-json | 12.70 s | 12.09 s |
| normal-json → excel | 24.09 s | 17.78 s |
| excel → normal-json + verify | 30.19 s | — (noisy) |
| excel → bson | **fails** (17 MB limit — see below) | — |
| bson → excel | not reached | — |

Stress profile (informational): 10 MB → 11.42 s; 50 MB → 54.95 s (dense 11-column
workbooks, ~1.3 M / 6.4 M cells).

## Known limitations surfaced by the run

1. **Excel → BSON, > ~16 MB output.** `bson@6` serializes into a fixed 17 MB
   internal buffer; a 10 MB workbook (~173k rows) already exceeds it. The converter
   now raises a typed `ERR_BSON_SIZE_LIMIT` instead of an opaque `ERR_OUT_OF_RANGE`
   crash (`backend/src/modules/converter/excelToBson.js`). **Owner decision:** raise
   the buffer (more memory), switch to a multi-document container format, or reject
   large BSON with a clear message.
2. **Excel → Workbook JSON, 50 MB — RESOLVED (streaming).** The per-cell schema
   serialises to one JSON document; at ~6.0 M cell objects the single
   `JSON.stringify` string exceeds V8's ~512 MB cap (`RangeError: Invalid string
   length`). Output is now streamed straight to a temp file with
   `writeJsonToFile` (`backend/src/modules/converter/streamingJson.js`) — byte-
   identical to `JSON.stringify(value, null, 2)` but written in 1 MB chunks with
   backpressure, never held as one string — and delivered through the file path
   (`outputPath` + `payload: null`, like the BSON/xlsx jobs). Note the output is
   **~39× the input** (per-cell verbose schema): a 10 MB workbook yields ~390 MB
   of JSON and a 50 MB workbook ~2 GB, so the 50 MB streaming case is disk-bound
   and should be timed on production hardware as part of the run below.
3. **Write/BSON/verify measured at 10 MB only.** `convertJsonToExcel` builds the
   whole workbook in memory, which would exceed this machine's heap at the
   ~865k-row 50 MB fixture.

## Production validation (approved — owner option A)

The 10 MB target is not met on this developer laptop (12.35 s vs 10 s). Owner
approved re-validating on production-class hardware; the dev-machine numbers above
characterise only this laptop. To run the SLA validation on the target host:

1. Check out the repo on the host, `cd backend && npm ci` (pulls `xlsx`, `exceljs`, `bson`).
2. Ensure the working copy is **not** cloud-synced (or run on an ephemeral disk) so
   fixture writes do not contend with sync.
3. Run, then capture `docs/performance-benchmark.json`:

```bash
cd <repo-root>
node --expose-gc scripts/testing/benchmark-conversions.mjs --profile=both --sizes=10 --runs=5 --warmup=1
node --expose-gc --max-old-space-size=6144 scripts/testing/benchmark-conversions.mjs --profile=both --sizes=50 --runs=1 --warmup=0
```

4. Pass criteria (judged `typical` profile, `excel→normal-json` median): 10 MB ≤ 10 s,
   50 MB ≤ 60 s. Record the host's `environment` block (auto-captured) so the result
   is traceable to real hardware.

## Reproducing elsewhere

- `--profile=both --sizes=10,50` in one process produces a single combined JSON
  (slower and heavier than the split runs above).
- Compare `judgedResults` in the emitted JSON. Thresholds are resource-bound, so the
  pass/fail is expected to differ from this developer laptop.
