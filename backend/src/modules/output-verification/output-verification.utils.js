/**
 * Canonicalisation + comparison helpers for the output verification engine.
 * Values coming from different runtimes (xlsx cells, JSON text, BSON documents)
 * are normalised into one comparable shape before equality is tested, so
 * Date/ObjectId/Long/Decimal128/Binary values compare by meaning, not by class.
 */

const DEFAULT_MAX_MISMATCHES = 25;
const MAX_PREVIEW_LENGTH = 160;

/** Normalises a value into a stable, serialisable representation. */
export function canonicalize(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return { __t: 'date', v: value.toISOString() };
  if (Buffer.isBuffer(value)) return { __t: 'binary', v: value.toString('base64') };
  if (Array.isArray(value)) return value.map(canonicalize);

  if (typeof value === 'object') {
    const bsonType = value._bsontype;
    if (bsonType) {
      if (bsonType === 'ObjectId') return { __t: 'objectId', v: value.toHexString() };
      if (bsonType === 'Long') return { __t: 'long', v: value.toString() };
      if (bsonType === 'Decimal128') return { __t: 'decimal128', v: value.toString() };
      if (bsonType === 'Binary') return { __t: 'binary', v: Buffer.from(value.buffer).toString('base64') };
      if (bsonType === 'Int32' || bsonType === 'Double') return Number(value.value);
      return { __t: bsonType.toLowerCase(), v: canonicalize(value.toJSON ? value.toJSON() : value) };
    }

    const sorted = {};
    for (const key of Object.keys(value).sort()) sorted[key] = canonicalize(value[key]);
    return sorted;
  }

  return value;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }

  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
}

/** True when two values are semantically identical after canonicalisation. */
export function valuesEqual(expected, actual) {
  return deepEqual(canonicalize(expected), canonicalize(actual));
}

/** Compact display value for a mismatch report line. */
export function previewValue(value) {
  let text;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(canonicalize(value));
  } catch {
    text = String(value);
  }
  if (text === undefined) text = String(value);
  return text.length > MAX_PREVIEW_LENGTH ? `${text.slice(0, MAX_PREVIEW_LENGTH)}…` : text;
}

/**
 * Collects per-element comparison results. Every compared element counts
 * towards coverage; each mismatch becomes a reportable error.
 */
export function createVerificationAccumulator({ maxMismatches = DEFAULT_MAX_MISMATCHES } = {}) {
  return {
    total: 0,
    matched: 0,
    mismatches: [],
    unsupported: [],

    compare(path, expected, actual) {
      this.total += 1;
      if (valuesEqual(expected, actual)) {
        this.matched += 1;
        return true;
      }
      if (this.mismatches.length < maxMismatches) {
        this.mismatches.push({
          path,
          expected: previewValue(expected),
          actual: previewValue(actual),
        });
      }
      return false;
    },

    unsupportedFeature(feature, detail, count = 1) {
      this.unsupported.push({ feature, detail, count });
    },
  };
}

function roundCoverage(matched, total) {
  if (total <= 0) return 100;
  return Math.round((matched / total) * 10000) / 100;
}

/**
 * Turns an accumulator into the public verification report consumed by the
 * worker, history entries and the admin inspector.
 */
export function buildVerificationReport(accumulator, {
  sourceFormat,
  targetFormat,
  checks = [],
  warnings = [],
  errors = [],
} = {}) {
  const { total, matched, mismatches, unsupported } = accumulator;
  const mismatchErrors = mismatches.map(
    (item) => `Mismatch at ${item.path}: expected ${item.expected}, received ${item.actual}`,
  );
  const allErrors = [...errors, ...mismatchErrors];

  return {
    verified: allErrors.length === 0,
    coveragePct: mismatches.length > 0 ? roundCoverage(matched, total) : roundCoverage(matched, Math.max(total, 0)),
    sourceFormat,
    targetFormat,
    totalElements: total,
    matchedElements: matched,
    checks: [
      ...checks,
      { name: 'element_comparison', passed: mismatches.length === 0, compared: total, matched },
    ],
    warnings,
    unsupported,
    errors: allErrors,
  };
}
