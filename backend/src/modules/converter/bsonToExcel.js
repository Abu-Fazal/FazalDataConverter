import ExcelJS from 'exceljs';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import {
  BSON,
  Binary,
  BSONRegExp,
  Decimal128,
  Double,
  Int32,
  Long,
  MaxKey,
  MinKey,
  ObjectId,
  Timestamp,
} from 'bson';
import { buildBsonSidecar } from './bsonSidecar.js';
import { excelPartsToSerial } from '../../../../shared/modules/converter/excelDate.js';

/**
 * BSON -> Excel (TRD §7.9 / §7.11).
 *
 * Documents are flattened into dotted columns, arrays are stored as JSON text,
 * and every value that cannot be represented faithfully in a cell is recorded
 * in a JSON metadata sidecar so the original BSON types can be reconstructed.
 */

const DATE_CELL_FORMAT = 'yyyy-mm-dd hh:mm:ss.000';
const BSON_TYPE_KEY = '__fdcBsonType';

function isBsonSpecial(value) {
  return Boolean(value?._bsontype) || value instanceof BSONRegExp;
}

function isPlainObject(value) {
  return value !== null
    && typeof value === 'object'
    && !Array.isArray(value)
    && !(value instanceof Date)
    && !isBsonSpecial(value);
}

/** True when a document should open as its own worksheet (sheet-name -> rows). */
export function detectBsonSheets(root) {
  if (isPlainObject(root)) {
    const keys = Object.keys(root);
    if (keys.length > 0 && keys.every((key) => Array.isArray(root[key]))) {
      return keys.map((name) => ({ name, documents: normalizeDocuments(root[name]) }));
    }
  }
  return [{ name: 'Data', documents: normalizeDocuments([root]) }];
}

function normalizeDocuments(values) {
  return values.map((value) => {
    if (isPlainObject(value)) return value;
    return { value };
  });
}

/** Flattens nested documents into leaf paths; arrays stay single leaves. */
export function collectLeaves(value, basePath = [], out = []) {
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      collectLeaves(child, [...basePath, key], out);
    }
    return out;
  }
  out.push({ path: basePath, value });
  return out;
}

function encodeForCell(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return { [BSON_TYPE_KEY]: 'date', ms: value.getTime() };
  if (Array.isArray(value)) return value.map(encodeForCell);
  if (value instanceof BSONRegExp) {
    return { [BSON_TYPE_KEY]: 'regex', pattern: value.pattern, flags: value.options };
  }

  switch (value?._bsontype) {
    case 'ObjectId':
      return { [BSON_TYPE_KEY]: 'objectId', hex: value.toHexString() };
    case 'Decimal128':
      return { [BSON_TYPE_KEY]: 'decimal128', raw: value.toString() };
    case 'Long':
      return { [BSON_TYPE_KEY]: 'long', raw: value.toString() };
    case 'Int32':
      return { [BSON_TYPE_KEY]: 'int32', value: value.value };
    case 'Double':
      return { [BSON_TYPE_KEY]: 'double', value: value.value };
    case 'Binary':
      return {
        [BSON_TYPE_KEY]: 'binary',
        base64: Buffer.from(value.buffer).toString('base64'),
        subtype: value.sub_type,
      };
    case 'Timestamp':
      return { [BSON_TYPE_KEY]: 'timestamp', t: value.t, i: value.i };
    case 'BSONRegExp':
      return { [BSON_TYPE_KEY]: 'regex', pattern: value.pattern, flags: value.options };
    case 'MinKey':
      return { [BSON_TYPE_KEY]: 'minKey' };
    case 'MaxKey':
      return { [BSON_TYPE_KEY]: 'maxKey' };
    default:
      break;
  }

  if (typeof value === 'object') {
    const encoded = {};
    for (const [key, child] of Object.entries(value)) encoded[key] = encodeForCell(child);
    return { [BSON_TYPE_KEY]: 'object', value: encoded };
  }
  return value;
}

/** Decodes a cell's JSON text back into BSON-aware values (inverse of encodeForCell). */
export function decodeFromCell(value) {
  if (Array.isArray(value)) return value.map(decodeFromCell);
  if (!value || typeof value !== 'object') return value;

  const marker = value[BSON_TYPE_KEY];
  if (marker) {
    switch (marker) {
      case 'date':
        return new Date(value.ms);
      case 'objectId':
        return new ObjectId(value.hex);
      case 'decimal128':
        return Decimal128.fromString(value.raw);
      case 'long':
        return Long.fromString(value.raw);
      case 'int32':
        return new Int32(value.value);
      case 'double':
        return new Double(value.value);
      case 'binary':
        return new Binary(Buffer.from(value.base64, 'base64'), value.subtype);
      case 'timestamp':
        return new Timestamp({ t: value.t, i: value.i });
      case 'regex':
        return new BSONRegExp(value.pattern, value.flags);
      case 'minKey':
        return new MinKey();
      case 'maxKey':
        return new MaxKey();
      case 'object': {
        const decoded = {};
        for (const [key, child] of Object.entries(value.value)) decoded[key] = decodeFromCell(child);
        return decoded;
      }
      default:
        return value;
    }
  }

  const decoded = {};
  for (const [key, child] of Object.entries(value)) decoded[key] = decodeFromCell(child);
  return decoded;
}

/** Serialises an array value into readable JSON text with BSON type markers. */
export function encodeArrayForCell(array) {
  return JSON.stringify(encodeForCell(array));
}

/** Parses an array cell back into its original BSON-aware value. */
export function decodeArrayFromCell(text) {
  return decodeFromCell(JSON.parse(text));
}

function dateToExcelSerial(date) {
  return excelPartsToSerial({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
  });
}

/**
 * Maps a single BSON value to a readable cell value plus the reconstruction
 * metadata needed for an exact round-trip.
 */
export function describeBsonValue(value) {
  if (value === null) return { type: 'null', cell: null };
  if (value === undefined) {
    return {
      type: 'undefined',
      cell: null,
      meta: { type: 'undefined' },
      warning: 'Undefined values cannot be represented in Excel; presence is kept in metadata.',
    };
  }
  if (value instanceof Date) {
    // Serials keep the value timezone-free; the exact epoch milliseconds live
    // in the sidecar because Excel serials cannot round-trip every instant.
    return {
      type: 'date',
      cell: dateToExcelSerial(value),
      meta: { type: 'date', ms: value.getTime() },
    };
  }
  if (value instanceof BSONRegExp) {
    return {
      type: 'regex',
      cell: value.pattern,
      meta: { type: 'regex', pattern: value.pattern, flags: value.options },
    };
  }

  switch (value?._bsontype) {
    case 'ObjectId':
      return { type: 'objectId', cell: value.toHexString(), meta: { type: 'objectId' } };
    case 'Decimal128': {
      const raw = value.toString();
      return { type: 'decimal128', cell: raw, meta: { type: 'decimal128', raw } };
    }
    case 'Long': {
      const raw = value.toString();
      const numeric = value.toNumber();
      const cell = Number.isSafeInteger(numeric) ? numeric : raw;
      return { type: 'long', cell, meta: { type: 'long', raw } };
    }
    case 'Int32':
      return { type: 'int32', cell: value.value, meta: { type: 'int32' } };
    case 'Double':
      if (!Number.isFinite(value.value)) {
        return { type: 'unsupported', cell: null, warning: `Non-finite double (${value.value}) is not supported.` };
      }
      return { type: 'double', cell: value.value, meta: { type: 'double' } };
    case 'Binary':
      return {
        type: 'binary',
        cell: Buffer.from(value.buffer).toString('base64'),
        meta: { type: 'binary', subtype: value.sub_type },
      };
    case 'Timestamp':
      return {
        type: 'timestamp',
        cell: `${value.t}:${value.i}`,
        meta: { type: 'timestamp', t: value.t, i: value.i },
      };
    case 'BSONRegExp':
      return {
        type: 'regex',
        cell: value.pattern,
        meta: { type: 'regex', pattern: value.pattern, flags: value.options },
      };
    case 'MinKey':
      return { type: 'minKey', cell: 'MinKey', meta: { type: 'minKey' } };
    case 'MaxKey':
      return { type: 'maxKey', cell: 'MaxKey', meta: { type: 'maxKey' } };
    case 'BSONSymbol':
      return { type: 'string', cell: String(value.value) };
    case 'Code':
      return {
        type: 'unsupported',
        cell: null,
        warning: 'JavaScript Code values are not supported and were not executed.',
      };
    case 'DBPointer':
      return { type: 'unsupported', cell: null, warning: 'DBPointer values are not supported.' };
    default:
      break;
  }

  if (Array.isArray(value)) return { type: 'array', cell: encodeArrayForCell(value), meta: { type: 'array' } };
  if (typeof value === 'boolean') return { type: 'boolean', cell: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return { type: 'unsupported', cell: null, warning: `Non-finite number (${value}) is not supported.` };
    }
    return Number.isInteger(value)
      ? { type: 'int32', cell: value, meta: { type: 'int32' } }
      : { type: 'double', cell: value, meta: { type: 'double' } };
  }
  return { type: 'string', cell: String(value) };
}

function buildHeaderIndex(documents) {
  const headerForPath = new Map();
  const pathForHeader = new Map();
  const used = new Map();
  const headers = [];

  for (const document of documents) {
    for (const { path: leafPath } of collectLeaves(document)) {
      const pathKey = JSON.stringify(leafPath);
      if (headerForPath.has(pathKey)) continue;

      let header = leafPath.length > 0 ? leafPath.join('.') : 'value';
      if (used.has(header) && used.get(header) !== pathKey) {
        let suffix = 2;
        while (used.has(`${header}~${suffix}`)) suffix += 1;
        header = `${header}~${suffix}`;
      }
      used.set(header, pathKey);
      headerForPath.set(pathKey, header);
      pathForHeader.set(header, leafPath);
      headers.push(header);
    }
  }

  return { headers, headerForPath, pathForHeader };
}

function styleHeaderRow(worksheet) {
  const headerRow = worksheet.getRow(1);
  headerRow.font = { name: 'Inter', size: 11, bold: true, color: { argb: 'FF151525' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFEEF2FF' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 26;
}

/**
 * Converts a BSON file into an Excel workbook plus its JSON metadata sidecar.
 */
export async function convertBsonToExcel(bsonPath, outputPath, options = {}) {
  const sourceBuffer = await fs.readFile(bsonPath);
  let root;
  try {
    root = BSON.deserialize(sourceBuffer, { promoteValues: false, promoteBuffers: true, bsonRegExp: true });
  } catch (error) {
    const invalid = new Error(`The file is not a valid BSON document: ${error.message}`);
    invalid.code = 'ERR_INVALID_BSON';
    throw invalid;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FazalDataConverter';
  workbook.created = new Date();

  const sidecarSheets = [];
  const warnings = [];
  let rowCount = 0;

  for (const { name, documents } of detectBsonSheets(root)) {
    const worksheet = workbook.addWorksheet(name);
    const { headers, pathForHeader, headerForPath } = buildHeaderIndex(documents);

    if (headers.length > 0) {
      worksheet.addRow(headers);
      styleHeaderRow(worksheet);
      headers.forEach((header, index) => {
        worksheet.getColumn(index + 1).width = Math.min(Math.max(header.length + 4, 12), 60);
      });
    }

    const sidecarRows = [];
    documents.forEach((document, rowIndex) => {
      const row = worksheet.getRow(rowIndex + 2);
      const present = [];
      const types = {};

      for (const { path: leafPath, value } of collectLeaves(document)) {
        const header = headerForPath.get(JSON.stringify(leafPath));
        const columnIndex = headers.indexOf(header) + 1;
        const described = describeBsonValue(value);

        present.push(header);
        if (columnIndex > 0 && described.cell !== null && described.cell !== undefined) {
          const cell = row.getCell(columnIndex);
          cell.value = described.cell;
          if (described.type === 'date') cell.numFmt = DATE_CELL_FORMAT;
        }

        if (described.meta) types[header] = described.meta;
        if (described.warning) {
          warnings.push({
            sheet: name,
            field: header,
            feature: `bson_${described.type}`,
            message: described.warning,
          });
        }
      }

      sidecarRows.push({ index: rowIndex, present, types });
      row.commit();
    });

    sidecarSheets.push({
      name,
      columns: headers,
      fields: Object.fromEntries(headers.map((header) => [header, { path: pathForHeader.get(header) }])),
      rows: sidecarRows,
    });
    rowCount += documents.length;
  }

  await workbook.xlsx.writeFile(outputPath);
  const workbookBuffer = await fs.readFile(outputPath);

  const sidecar = buildBsonSidecar({
    conversionId: options.conversionId || crypto.randomUUID(),
    sourceFileName: options.originalFilename || path.basename(bsonPath),
    sourceBuffer,
    workbookFileName: options.workbookFileName || path.basename(outputPath),
    workbookBuffer,
    sheets: sidecarSheets,
    warnings,
  });

  const sidecarPath = options.sidecarPath
    || path.join(path.dirname(outputPath), `${path.basename(outputPath)}.metadata.json`);
  await fs.writeFile(sidecarPath, JSON.stringify(sidecar, null, 2), 'utf-8');

  return {
    outputPath,
    sidecarPath,
    sidecar,
    sheetCount: sidecarSheets.length,
    sheets: sidecarSheets.map((sheet) => sheet.name),
    rowCount,
    sizeBytes: workbookBuffer.length,
    warnings,
  };
}
