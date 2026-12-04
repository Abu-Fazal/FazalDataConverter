import fs from 'fs/promises';
import path from 'path';
import xlsx from 'xlsx';
import { BSON } from 'bson';
import { detectSuspiciousFile } from './malware.service.js';

export const SUPPORTED_EXTENSIONS = Object.freeze(['.xlsx', '.xls', '.xlsm', '.json', '.js', '.bson']);

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const OLE2_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(buffer, signature) {
  if (buffer.length < signature.length) return false;
  return signature.every((byte, index) => buffer[index] === byte);
}

function skipUtf8Bom(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return 3;
  }
  return 0;
}

function firstVisibleChar(buffer) {
  const offset = skipUtf8Bom(buffer);
  for (let index = offset; index < buffer.length; index += 1) {
    const byte = buffer[index];
    if (byte === 0x20 || byte === 0x09 || byte === 0x0a || byte === 0x0d) continue;
    return String.fromCharCode(byte);
  }
  return '';
}

function looksLikeText(buffer) {
  return buffer.length > 0 && !buffer.includes(0x00);
}

function invalid(status, code, reason, detected = 'unknown', extra = {}) {
  return { isValid: false, status, code, detected, reason, ...extra };
}

function valid(detected) {
  return { isValid: true, status: 200, code: null, detected, reason: null };
}

function shortError(error) {
  const message = String(error?.message || error || 'unknown error');
  return message.length > 160 ? `${message.slice(0, 157)}...` : message;
}

/**
 * Structural read of an Excel container. SheetJS auto-detects BIFF8/OLE2
 * legacy workbooks (.xls) and ZIP-based workbooks (.xlsx, .xlsm).
 */
function assertReadableWorkbook(filePath) {
  let workbook;
  try {
    workbook = xlsx.readFile(filePath, { cellFormula: false, cellDates: false, dense: false });
  } catch (error) {
    return invalid(422, 'INVALID_FILE_STRUCTURE', `The workbook could not be parsed: ${shortError(error)}`);
  }

  if (!Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    return invalid(422, 'INVALID_FILE_STRUCTURE', 'The workbook does not contain any worksheets.');
  }

  return null;
}

function assertReadableBson(buffer) {
  if (buffer.length < 5) {
    return invalid(422, 'INVALID_FILE_STRUCTURE', 'The BSON payload is too short to contain a document.');
  }

  let offset = 0;
  while (offset < buffer.length) {
    if (buffer.length - offset < 5) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', 'The BSON payload ends with a truncated document.');
    }

    const documentSize = buffer.readInt32LE(offset);
    if (documentSize < 5 || offset + documentSize > buffer.length) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', 'The BSON document length header is invalid.');
    }

    if (buffer[offset + documentSize - 1] !== 0x00) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', 'The BSON document is missing its trailing null terminator.');
    }

    try {
      BSON.deserialize(buffer.subarray(offset, offset + documentSize), {
        promoteValues: false,
        promoteBuffers: true,
        bsonRegExp: true,
      });
    } catch (error) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', `The BSON document could not be parsed: ${shortError(error)}`);
    }

    offset += documentSize;
  }

  return null;
}

/**
 * Layer 1: extension allow-list, layer 2: file signature (magic bytes),
 * layer 3: structural parse (TRD §12.1). Renamed files whose real format is
 * a different supported container are rejected with 415; files that match a
 * signature but cannot be parsed are rejected with 422.
 */
export async function validateUploadedFile(filePath, originalName) {
  const extension = path.extname(String(originalName || filePath)).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(extension)) {
    return invalid(415, 'UNSUPPORTED_MEDIA_TYPE', `File type ${extension || '(none)'} is not supported.`);
  }

  const ext = extension.slice(1);

  let stat;
  let handle;
  try {
    stat = await fs.stat(filePath);
    handle = await fs.open(filePath, 'r');
  } catch (error) {
    return invalid(422, 'INVALID_FILE_STRUCTURE', `The uploaded file could not be read: ${shortError(error)}`);
  }

  try {
    if (stat.size === 0) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', 'The uploaded file is empty.');
    }

    const header = Buffer.alloc(Math.min(stat.size, 4096));
    await handle.read(header, 0, header.length, 0);

    const fileBuffer = await fs.readFile(filePath);
    const detection = detectSuspiciousFile({ buffer: fileBuffer, fileName: originalName, extension });
    if (detection.suspicious) {
      return invalid(
        422,
        'MALICIOUS_FILE_QUARANTINED',
        `The file was rejected by the security scanner: ${detection.signals[0].reason}`,
        ext,
        { quarantine: true, signals: detection.signals },
      );
    }

    const isZip = startsWith(header, ZIP_SIGNATURE);
    const isOle2 = startsWith(header, OLE2_SIGNATURE);
    const isBsonHeader = !isZip
      && !isOle2
      && header.length >= 4
      && header.readInt32LE(0) >= 5
      && header.readInt32LE(0) <= stat.size;

    if (ext === 'xlsx' || ext === 'xlsm') {
      if (isOle2) {
        return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains a legacy Excel binary (.xls) but was renamed to ' + extension + '.');
      }
      if (!isZip) {
        if (firstVisibleChar(header) === '{' || firstVisibleChar(header) === '[') {
          return invalid(415, 'MISMATCHED_FILE_TYPE', `The file contains JSON data but was renamed to ${extension}.`);
        }
        return invalid(422, 'INVALID_FILE_STRUCTURE', 'The file does not contain a valid Excel ZIP container.');
      }
      return assertReadableWorkbook(filePath) || valid(ext);
    }

    if (ext === 'xls') {
      if (isZip) {
        return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains a ZIP-based workbook but was renamed to .xls; save it as .xlsx.');
      }
      if (!isOle2) {
        if (firstVisibleChar(header) === '{' || firstVisibleChar(header) === '[') {
          return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains JSON data but was renamed to .xls.');
        }
        return invalid(422, 'INVALID_FILE_STRUCTURE', 'The file does not contain a valid legacy Excel (OLE2) container.');
      }
      return assertReadableWorkbook(filePath) || valid(ext);
    }

    if (ext === 'json') {
      if (isZip || isOle2) {
        return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains an Excel workbook but was renamed to .json.');
      }
      const content = fileBuffer.toString('utf-8');
      try {
        JSON.parse(content);
      } catch (error) {
        return invalid(422, 'INVALID_FILE_STRUCTURE', `The JSON payload is not valid: ${shortError(error)}`);
      }
      return valid(ext);
    }

    if (ext === 'bson') {
      if (isZip || isOle2) {
        return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains an Excel workbook but was renamed to .bson.');
      }
      if (!isBsonHeader) {
        return invalid(422, 'INVALID_FILE_STRUCTURE', 'The file does not contain a valid BSON document header.');
      }
      const content = fileBuffer;
      return assertReadableBson(content) || valid(ext);
    }

    // ext === 'js'
    if (isZip || isOle2) {
      return invalid(415, 'MISMATCHED_FILE_TYPE', 'The file contains an Excel workbook but was renamed to .js.');
    }
    if (!looksLikeText(header)) {
      return invalid(422, 'INVALID_FILE_STRUCTURE', 'The file contains binary data and cannot be parsed as JavaScript source.');
    }
    return valid(ext);
  } catch (error) {
    return invalid(422, 'INVALID_FILE_STRUCTURE', `The uploaded file could not be verified: ${shortError(error)}`);
  } finally {
    await handle.close();
  }
}
