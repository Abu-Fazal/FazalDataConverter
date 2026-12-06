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
import xlsx from 'xlsx';
import fs from 'fs/promises';
import { assertValidBsonSidecar } from './bsonSidecar.js';
import { decodeArrayFromCell } from './bsonToExcel.js';

/**
 * Excel -> BSON (TRD §7.9 / §7.10).
 *
 * Without a metadata sidecar the column name and cell value decide the BSON
 * type. With a sidecar produced by BSON -> Excel, the recorded types are
 * authoritative and the workbook hash must match before conversion starts.
 */

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

// bson@6 serializes into a fixed 17 MB internal buffer; larger payloads throw
// ERR_OUT_OF_RANGE. We surface that as a typed conversion error instead.
const BSON_SERIALIZE_LIMIT_BYTES = 17 * 1024 * 1024;

export class BsonConversionError extends Error {
  constructor(message, { code = 'ERR_BSON_CONVERSION', details = [] } = {}) {
    super(message);
    this.name = 'BsonConversionError';
    this.code = code;
    this.details = details;
  }
}

/** Validates whether a 24-char hex string is a valid MongoDB ObjectId (TRD §7.10). */
export function isValidObjectId(str) {
  return typeof str === 'string' && OBJECT_ID_PATTERN.test(str);
}

function readSheetRows(worksheet) {
  if (!worksheet || !worksheet['!ref']) return { headers: [], rows: [] };

  const matrix = xlsx.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: true,
  });
  if (matrix.length === 0) return { headers: [], rows: [] };

  const headerRow = matrix[0] || [];
  const headers = headerRow.map((value, index) => (
    value === null || value === undefined || String(value).trim() === ''
      ? `Column_${index + 1}`
      : String(value)
  ));

  const rows = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const values = matrix[index] || [];
    const isEmpty = headers.every((_, column) => {
      const value = values[column];
      return value === null || value === undefined || value === '';
    });
    if (isEmpty) continue;
    rows.push({ values, rowNumber: index + 1 });
  }

  return { headers, rows };
}

function isJsonContainer(value) {
  const trimmed = value.trim();
  return (trimmed.startsWith('{') && trimmed.endsWith('}'))
    || (trimmed.startsWith('[') && trimmed.endsWith(']'));
}

function looksLikeObjectIdField(header) {
  return header === '_id' || header.endsWith('Id') || header.endsWith('_id');
}

function inferValue(header, value, context) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      context.errors.push(`Row ${context.rowNumber}, field "${header}": non-finite numbers are not supported.`);
      return null;
    }
    if (!Number.isInteger(value)) return value;
    return value >= INT32_MIN && value <= INT32_MAX ? value : Long.fromNumber(value);
  }

  if (typeof value === 'string') {
    if (header === '_id') {
      if (isValidObjectId(value)) return new ObjectId(value);
      context.invalidObjectIds.push({
        row: context.rowNumber,
        field: header,
        value,
        reason: 'ObjectId must be a 24-character hexadecimal string.',
      });
      return null;
    }
    if (looksLikeObjectIdField(header) && isValidObjectId(value)) return new ObjectId(value);

    if (isJsonContainer(value)) {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
  }

  return value;
}

function setByPath(document, pathSegments, value) {
  if (!Array.isArray(pathSegments) || pathSegments.length === 0) {
    document.value = value;
    return document;
  }

  let node = document;
  for (let index = 0; index < pathSegments.length - 1; index += 1) {
    const segment = pathSegments[index];
    if (node[segment] === null || typeof node[segment] !== 'object' || Array.isArray(node[segment])) {
      node[segment] = {};
    }
    node = node[segment];
  }
  node[pathSegments[pathSegments.length - 1]] = value;
  return document;
}

function reconstructValue(type, cellValue, meta, context) {
  switch (type) {
    case 'objectId':
      if (isValidObjectId(cellValue)) return new ObjectId(cellValue);
      context.invalidObjectIds.push({
        row: context.rowNumber,
        field: context.header,
        value: cellValue,
        reason: 'ObjectId must be a 24-character hexadecimal string.',
      });
      return null;
    case 'decimal128': {
      const raw = String(meta?.raw ?? cellValue);
      try {
        return Decimal128.fromString(raw);
      } catch {
        context.errors.push(`Row ${context.rowNumber}, field "${context.header}": "${raw}" is not a valid Decimal128 value.`);
        return null;
      }
    }
    case 'long':
      return Long.fromString(String(meta?.raw ?? cellValue));
    case 'int32':
      return new Int32(Math.trunc(Number(cellValue)));
    case 'double':
      return new Double(Number(cellValue));
    case 'date':
      return new Date(Number(meta?.ms));
    case 'binary':
      return new Binary(Buffer.from(String(cellValue ?? ''), 'base64'), Number(meta?.subtype ?? 0));
    case 'timestamp':
      return new Timestamp({ t: Number(meta?.t), i: Number(meta?.i) });
    case 'regex':
      return new BSONRegExp(String(meta?.pattern ?? cellValue ?? ''), String(meta?.flags ?? ''));
    case 'minKey':
      return new MinKey();
    case 'maxKey':
      return new MaxKey();
    case 'array':
      return decodeArrayFromCell(String(cellValue ?? '[]'));
    case 'undefined':
      context.warnings?.push(
        `Row ${context.rowNumber}, field "${context.header}": BSON Undefined cannot be serialized and was dropped.`,
      );
      return undefined;
    case 'null':
      return null;
    case 'boolean':
      return Boolean(cellValue);
    case 'string':
      return cellValue === null || cellValue === undefined ? null : String(cellValue);
    default:
      return cellValue;
  }
}

function buildDocumentFromSidecar({ headers, values, rowNumber, sheetMeta, usedHeaders }) {
  const document = {};
  const context = { rowNumber, errors: [], invalidObjectIds: [], warnings: [], header: '' };
  const metaRow = sheetMeta.rows?.[values.index];
  if (!metaRow) {
    throw new BsonConversionError(
      `Row ${rowNumber} has no matching row metadata in the sidecar.`,
      { code: 'ERR_SIDECAR_INVALID', details: [`Row ${rowNumber} is missing from the sidecar sheet "${sheetMeta.name}".`] },
    );
  }

  const present = new Set(metaRow.present || []);
  headers.forEach((header, columnIndex) => {
    if (!usedHeaders.has(header)) return;

    const cellValue = values.row[columnIndex];
    if (!present.has(header)) {
      if (cellValue !== null && cellValue !== undefined && cellValue !== '') {
        throw new BsonConversionError(
          `Cell ${header} in row ${rowNumber} is not described by the sidecar.`,
          { code: 'ERR_SIDECAR_INVALID', details: [`Unexpected value in ${header} (row ${rowNumber}).`] },
        );
      }
      return;
    }

    const pathSegments = sheetMeta.fields?.[header]?.path;
    if (!Array.isArray(pathSegments)) {
      throw new BsonConversionError(
        `Sidecar is missing the field mapping for "${header}".`,
        { code: 'ERR_SIDECAR_INVALID', details: [`No path mapping for ${header} in sheet "${sheetMeta.name}".`] },
      );
    }

    const meta = metaRow.types?.[header];
    let type = meta?.type;
    if (!type) {
      if (cellValue === null || cellValue === undefined) type = 'null';
      else if (typeof cellValue === 'boolean') type = 'boolean';
      else type = 'string';
    }

    context.header = header;
    const value = reconstructValue(type, cellValue, meta, context);
    setByPath(document, pathSegments, value);
  });

  if (context.errors.length > 0) {
    throw new BsonConversionError(
      `Row ${rowNumber} contains values that cannot be converted to BSON.`,
      { code: 'ERR_INVALID_BSON_VALUE', details: context.errors },
    );
  }

  return { document, invalidObjectIds: context.invalidObjectIds, warnings: context.warnings };
}

function assertSidecarMatchesWorkbook(sidecar, workbook) {
  const sidecarNames = sidecar.sheets.map((sheet) => sheet.name);
  if (JSON.stringify(sidecarNames) !== JSON.stringify(workbook.SheetNames)) {
    throw new BsonConversionError(
      'The workbook sheets do not match the metadata sidecar.',
      {
        code: 'ERR_SIDECAR_INVALID',
        details: [`Workbook sheets: ${workbook.SheetNames.join(', ')}; sidecar sheets: ${sidecarNames.join(', ')}`],
      },
    );
  }
}

async function loadSidecar(options) {
  if (options.sidecar) return options.sidecar;
  if (options.sidecarPath) {
    try {
      return JSON.parse(await fs.readFile(options.sidecarPath, 'utf-8'));
    } catch (error) {
      throw new BsonConversionError(
        'The metadata sidecar could not be read.',
        { code: 'ERR_SIDECAR_INVALID', details: [error.message] },
      );
    }
  }
  return null;
}

/**
 * Converts Excel worksheet data into a serialized BSON buffer. When a metadata
 * sidecar is supplied it must validate (hash, conversion ID, schema version)
 * before any value is reconstructed.
 */
export async function convertExcelToBson(filePath, outputPath, options = {}) {
  const workbook = xlsx.readFile(filePath, { cellDates: true, cellStyles: true });
  const sidecar = await loadSidecar(options);

  if (sidecar) {
    const workbookBuffer = await fs.readFile(filePath);
    assertValidBsonSidecar(sidecar, {
      workbookBuffer,
      expectedConversionId: options.conversionId,
      expectedFileName: options.originalFilename,
    });
    assertSidecarMatchesWorkbook(sidecar, workbook);
  }

  const bsonDocuments = {};
  const invalidObjectIds = [];
  const warnings = [];

  for (const sheetName of workbook.SheetNames) {
    const { headers, rows } = readSheetRows(workbook.Sheets[sheetName]);
    const sheetMeta = sidecar?.sheets.find((sheet) => sheet.name === sheetName);

    if (sheetMeta) {
      if (JSON.stringify(sheetMeta.columns) !== JSON.stringify(headers)) {
        throw new BsonConversionError(
          `Sheet "${sheetName}" columns do not match the metadata sidecar.`,
          { code: 'ERR_SIDECAR_INVALID', details: ['Workbook headers differ from the recorded sidecar columns.'] },
        );
      }
      if (sheetMeta.rows.length !== rows.length) {
        throw new BsonConversionError(
          `Sheet "${sheetName}" row count does not match the metadata sidecar.`,
          { code: 'ERR_SIDECAR_INVALID', details: [`Sidecar has ${sheetMeta.rows.length} row(s); workbook has ${rows.length}.`] },
        );
      }

      const usedHeaders = new Set(sheetMeta.columns);
      const documents = rows.map((row, index) => {
        const built = buildDocumentFromSidecar({
          headers,
          values: { row: row.values, index },
          rowNumber: row.rowNumber,
          sheetMeta,
          usedHeaders,
        });
        invalidObjectIds.push(...built.invalidObjectIds);
        warnings.push(...built.warnings.map((message) => ({
          sheet: sheetName,
          feature: 'bson_undefined',
          message,
        })));
        return built.document;
      });
      bsonDocuments[sheetName] = documents;
      continue;
    }

    const context = { errors: [], invalidObjectIds: [] };
    bsonDocuments[sheetName] = rows.map((row) => {
      const document = {};
      context.rowNumber = row.rowNumber;
      headers.forEach((header, columnIndex) => {
        document[header] = inferValue(header, row.values[columnIndex], context);
      });
      return document;
    });
    invalidObjectIds.push(...context.invalidObjectIds);
    warnings.push(...context.errors.map((message) => ({
      sheet: sheetName,
      feature: 'bson_numeric_range',
      message,
    })));
  }

  if (invalidObjectIds.length > 0) {
    const detail = invalidObjectIds
      .map((item) => `Row ${item.row}, field "${item.field}": ${item.reason}`)
      .join(' ');
    throw new BsonConversionError(
      `Invalid ObjectId value(s) rejected: ${detail}`,
      { code: 'ERR_INVALID_OBJECT_ID', details: invalidObjectIds },
    );
  }

  const documentCount = Object.values(bsonDocuments).reduce((sum, docs) => sum + docs.length, 0);
  let serializedBinary;
  try {
    serializedBinary = BSON.serialize(bsonDocuments);
  } catch (error) {
    if (error instanceof RangeError || error?.code === 'ERR_OUT_OF_RANGE') {
      throw new BsonConversionError(
        `The BSON output exceeds the ${BSON_SERIALIZE_LIMIT_BYTES / (1024 * 1024)} MB serialization limit `
          + `(${documentCount} row(s) across ${workbook.SheetNames.length} sheet(s)).`,
        {
          code: 'ERR_BSON_SIZE_LIMIT',
          details: [
            'bson@6 serializes into a fixed internal buffer; large workbooks cannot be emitted as a single document.',
            error.message,
          ],
        },
      );
    }
    throw error;
  }
  await fs.writeFile(outputPath, serializedBinary);

  return {
    outputPath,
    sizeBytes: serializedBinary.length,
    sheetCount: workbook.SheetNames.length,
    sheets: workbook.SheetNames,
    documentCount,
    sidecarValidated: Boolean(sidecar),
    warnings,
  };
}

/** Deserializes a BSON binary buffer into a readable JavaScript object. */
export async function deserializeBson(filePath) {
  const buffer = await fs.readFile(filePath);
  return BSON.deserialize(buffer, { promoteValues: false, promoteBuffers: true, bsonRegExp: true });
}
