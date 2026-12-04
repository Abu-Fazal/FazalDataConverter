import crypto from 'crypto';

/**
 * BSON reconstruction metadata sidecar (TRD §7.11).
 *
 * The sidecar is a plain JSON file delivered next to the generated workbook.
 * It records the mapping needed to rebuild the original BSON documents and a
 * SHA-256 hash of the workbook so a mismatched workbook/sidecar pair is never
 * accepted silently.
 */

export const BSON_SIDECAR_SCHEMA_VERSION = '1.0.0';
export const SUPPORTED_SIDECAR_VERSIONS = Object.freeze([BSON_SIDECAR_SCHEMA_VERSION]);

export function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function buildBsonSidecar({
  conversionId,
  sourceFileName,
  sourceBuffer,
  workbookFileName,
  workbookBuffer,
  sheets,
  warnings = [],
}) {
  if (!conversionId || typeof conversionId !== 'string') {
    throw new Error('A conversion ID is required to build the BSON metadata sidecar.');
  }
  if (!Array.isArray(sheets)) {
    throw new Error('BSON metadata sidecar requires sheet metadata.');
  }

  return {
    schemaVersion: BSON_SIDECAR_SCHEMA_VERSION,
    conversionId,
    createdAt: new Date().toISOString(),
    converter: 'FazalDataConverter Core Engine v1.0.0',
    source: {
      format: 'bson',
      fileName: sourceFileName || null,
      sizeBytes: sourceBuffer ? sourceBuffer.length : null,
      sha256: sourceBuffer ? sha256Hex(sourceBuffer) : null,
    },
    workbook: {
      fileName: workbookFileName || null,
      sha256: workbookBuffer ? sha256Hex(workbookBuffer) : null,
    },
    sheets,
    warnings,
  };
}

/**
 * Validates a sidecar against the workbook it travels with. Missing, corrupt,
 * mismatched or unsupported metadata is reported, never ignored.
 */
export function validateBsonSidecar(sidecar, {
  workbookBuffer,
  expectedConversionId,
  expectedFileName,
} = {}) {
  const errors = [];

  if (!sidecar || typeof sidecar !== 'object' || Array.isArray(sidecar)) {
    return { valid: false, errors: ['Metadata sidecar is missing or is not a JSON object.'] };
  }

  if (!SUPPORTED_SIDECAR_VERSIONS.includes(sidecar.schemaVersion)) {
    errors.push(
      `Unsupported metadata schema version "${sidecar.schemaVersion ?? 'missing'}". `
      + `Supported version(s): ${SUPPORTED_SIDECAR_VERSIONS.join(', ')}.`,
    );
  }

  if (typeof sidecar.conversionId !== 'string' || sidecar.conversionId.trim() === '') {
    errors.push('Metadata sidecar is missing its conversion ID.');
  } else if (expectedConversionId && sidecar.conversionId !== expectedConversionId) {
    errors.push('Metadata sidecar conversion ID does not match the requested conversion.');
  }

  if (!Array.isArray(sidecar.sheets)) {
    errors.push('Metadata sidecar is missing sheet mapping data.');
  }

  const sidecarHash = sidecar.workbook?.sha256;
  if (typeof sidecarHash !== 'string' || sidecarHash.length === 0) {
    errors.push('Metadata sidecar is missing the workbook hash.');
  } else if (workbookBuffer && sha256Hex(workbookBuffer) !== sidecarHash) {
    errors.push('Workbook hash does not match the metadata sidecar; the pair may have been modified.');
  }

  if (expectedFileName && sidecar.workbook?.fileName && sidecar.workbook.fileName !== expectedFileName) {
    errors.push('Metadata sidecar original workbook filename does not match the provided file.');
  }

  return { valid: errors.length === 0, errors };
}

/** Throws an ERR_SIDECAR_INVALID error carrying every validation failure. */
export function assertValidBsonSidecar(sidecar, options) {
  const result = validateBsonSidecar(sidecar, options);
  if (!result.valid) {
    const error = new Error(`BSON metadata sidecar validation failed: ${result.errors.join(' ')}`);
    error.code = 'ERR_SIDECAR_INVALID';
    error.details = result.errors;
    throw error;
  }
  return sidecar;
}
