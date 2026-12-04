import fs from 'fs/promises';
import xlsx from 'xlsx';
import { BSON, ObjectId, Long } from 'bson';
import { logger } from '../../core/logger/logger.service.js';
import { applyCellOverrides } from '../converter/cellOverrides.js';
import { validateBsonSidecar } from '../converter/bsonSidecar.js';
import { collectLeaves, describeBsonValue, detectBsonSheets } from '../converter/bsonToExcel.js';
import { excelReadOptions, readExcelCell } from '../../../../shared/modules/converter/excelDate.js';
import { extractSheetJsStyle } from '../../../../shared/modules/converter/excelStyle.js';
import {
  createVerificationAccumulator,
  buildVerificationReport,
  valuesEqual,
} from './output-verification.utils.js';

/**
 * Output Verification Engine (TRD §7.16 & PRD §2.3).
 *
 * Each direction is verified by independently re-deriving the expected model
 * from the source and comparing it element-by-element against the produced
 * output. Coverage is the real matched/compared ratio; features that cannot be
 * compared are surfaced in `unsupported` instead of being silently ignored.
 */

function readWorkbook(filePath, options = excelReadOptions()) {
  return xlsx.readFile(filePath, options);
}

const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

function sheetNamesFor(workbook, selectedSheets) {
  return selectedSheets && selectedSheets.length > 0
    ? workbook.SheetNames.filter((name) => selectedSheets.includes(name))
    : workbook.SheetNames;
}

function mergeRangesOf(worksheet) {
  return (worksheet?.['!merges'] || []).map((range) => xlsx.utils.encode_range(range));
}

// ---------------------------------------------------------------------------
// Excel -> JSON
// ---------------------------------------------------------------------------

function extractNormalSheet(worksheet, overrides, sheetName, date1904) {
  const sheet = {
    headers: [],
    rows: [],
    mergedRanges: [],
    formulaWithoutCache: 0,
    formulas: {},
    styles: {},
  };
  if (!worksheet || !worksheet['!ref']) return sheet;

  applyCellOverrides(worksheet, overrides, sheetName);

  const range = xlsx.utils.decode_range(worksheet['!ref']);
  const headerCounts = {};

  const collectSidecar = (address, cell) => {
    if (!cell) return;
    const key = `${sheetName}!${address}`;
    if (cell.f) sheet.formulas[key] = cell.f;
    const style = extractSheetJsStyle(cell);
    if (style) sheet.styles[key] = style;
  };

  for (let col = range.s.c; col <= range.e.c; col += 1) {
    const address = xlsx.utils.encode_cell({ r: range.s.r, c: col });
    const cell = worksheet[address];
    collectSidecar(address, cell);
    let header = cell && cell.v !== undefined ? String(cell.v).trim() : '';
    if (!header) header = `Column_${col + 1}`;

    if (headerCounts[header]) {
      headerCounts[header] += 1;
      sheet.headers.push(`${header}_${headerCounts[header]}`);
    } else {
      headerCounts[header] = 1;
      sheet.headers.push(header);
    }
  }

  for (let row = range.s.r + 1; row <= range.e.r; row += 1) {
    let isEmpty = true;
    const values = [];

    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const address = xlsx.utils.encode_cell({ r: row, c: col });
      const cell = worksheet[address];
      collectSidecar(address, cell);
      if (cell && cell.f && (cell.t === 'z' || cell.v === undefined)) sheet.formulaWithoutCache += 1;

      let value = null;
      if (cell && cell.v !== undefined) {
        isEmpty = false;
        value = readExcelCell(cell, { date1904 }).value;
      }
      values.push(value);
    }

    if (!isEmpty) sheet.rows.push({ excelRow: row + 1, values });
  }

  sheet.mergedRanges = mergeRangesOf(worksheet);
  return sheet;
}

function workbookVisibility(metaByName, sheetName) {
  const hidden = metaByName.get(sheetName)?.Hidden;
  if (hidden === 2) return 'veryHidden';
  if (hidden === 1) return 'hidden';
  return 'visible';
}

function workbookFormula(cell) {
  if (!cell?.f) return null;
  return cell.f.startsWith('=') ? cell.f : `=${cell.f}`;
}

function workbookColumns(worksheet) {
  const columns = [];
  (worksheet?.['!cols'] || []).forEach((column, index) => {
    if (!column) return;
    const width = typeof column.width === 'number'
      ? column.width
      : (typeof column.wch === 'number' ? column.wch : undefined);
    if (width === undefined && !column.hidden) return;
    const entry = { index };
    if (width !== undefined) entry.width = width;
    if (column.hidden) entry.hidden = true;
    columns.push(entry);
  });
  return columns;
}

function workbookRowMetadata(worksheet) {
  const rowMetadata = [];
  (worksheet?.['!rows'] || []).forEach((row, index) => {
    if (!row) return;
    const height = typeof row.hpt === 'number'
      ? row.hpt
      : (typeof row.hpx === 'number' ? row.hpx : undefined);
    if (height === undefined && !row.hidden) return;
    const entry = { index: index + 1 };
    if (height !== undefined) entry.height = height;
    if (row.hidden) entry.hidden = true;
    rowMetadata.push(entry);
  });
  return rowMetadata;
}

function extractWorkbookSheet(worksheet, overrides, sheetName, sheetIndex, visibility, date1904) {
  const sheet = {
    name: sheetName,
    index: sheetIndex,
    visibility,
    dimension: 'A1:A1',
    columns: [],
    rows: [],
    mergedRanges: [],
    rowMetadata: [],
    metadata: {},
    formulaWarnings: 0,
  };
  if (!worksheet || !worksheet['!ref']) return sheet;

  applyCellOverrides(worksheet, overrides, sheetName);

  const range = xlsx.utils.decode_range(worksheet['!ref']);
  sheet.dimension = worksheet['!ref'];
  sheet.mergedRanges = mergeRangesOf(worksheet);
  sheet.columns = workbookColumns(worksheet);
  sheet.rowMetadata = workbookRowMetadata(worksheet);

  for (let row = range.s.r; row <= range.e.r; row += 1) {
    const cells = [];
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const address = xlsx.utils.encode_cell({ r: row, c: col });
      const cell = worksheet[address];
      const style = extractSheetJsStyle(cell);
      if (!cell || (cell.v === undefined && !cell.f && !style)) continue;

      const { value, type } = readExcelCell(cell, { date1904 });
      if (cell.f && (cell.t === 'z' || cell.v === undefined)) sheet.formulaWarnings += 1;

      cells.push({
        address,
        value,
        type: type || 'null',
        formula: workbookFormula(cell),
        style,
      });
    }

    if (cells.length > 0) sheet.rows.push({ index: row + 1, cells });
  }

  return sheet;
}

function sidecarForSheet(sidecar, sheetName) {
  const prefix = `${sheetName}!`;
  const entries = {};
  for (const [key, value] of Object.entries(sidecar || {})) {
    if (key.startsWith(prefix)) entries[key] = value;
  }
  return entries;
}

function compareNormalSheets(expectedSheets, converted, acc) {
  const actualData = converted?.data;
  const actualNames = Object.keys(actualData || {});
  const expectedNames = expectedSheets.map((sheet) => sheet.name);

  acc.compare('workbook.sheetNames', expectedNames, actualNames);

  for (const sheet of expectedSheets) {
    const actualRows = Array.isArray(actualData?.[sheet.name]) ? actualData[sheet.name] : [];
    acc.compare(`${sheet.name}.rowCount`, sheet.rows.length, actualRows.length);

    // Normal JSON carries headers only through populated rows; a header-only
    // sheet has no row object to compare against.
    if (actualRows.length > 0) {
      const firstRow = actualRows[0] || {};
      acc.compare(`${sheet.name}.headers`, sheet.headers, Object.keys(firstRow));
    }

    for (let rowIndex = 0; rowIndex < sheet.rows.length; rowIndex += 1) {
      const expectedRow = sheet.rows[rowIndex];
      const actualRow = actualRows[rowIndex] || {};
      for (let col = 0; col < sheet.headers.length; col += 1) {
        acc.compare(
          `${sheet.name}[row ${expectedRow.excelRow}].${sheet.headers[col]}`,
          expectedRow.values[col],
          actualRow[sheet.headers[col]],
        );
      }
    }

    acc.compare(
      `${sheet.name}.formulas`,
      sheet.formulas,
      sidecarForSheet(converted?.formulas, sheet.name),
    );
    acc.compare(
      `${sheet.name}.styles`,
      sheet.styles,
      sidecarForSheet(converted?.styles, sheet.name),
    );

    if (sheet.mergedRanges.length > 0) {
      acc.unsupportedFeature(
        'merged_cells',
        `Sheet "${sheet.name}" has ${sheet.mergedRanges.length} merged range(s) that normal JSON mode does not represent.`,
        sheet.mergedRanges.length,
      );
    }
    if (sheet.formulaWithoutCache > 0) {
      acc.unsupportedFeature(
        'formula_without_cached_value',
        `Sheet "${sheet.name}" has ${sheet.formulaWithoutCache} formula cell(s) with no cached result; normal mode exports null.`,
        sheet.formulaWithoutCache,
      );
    }
  }
}

function compareWorkbookSheets(expected, converted, acc) {
  const actualSheets = Array.isArray(converted?.sheets) ? converted.sheets : [];
  const actualByName = new Map(actualSheets.map((sheet) => [sheet.name, sheet]));
  const convertedWarnings = Array.isArray(converted?.metadata?.warnings)
    ? converted.metadata.warnings
    : [];

  acc.compare('schemaVersion', '1.0.0', converted?.schemaVersion);
  acc.compare('workbook.sheetCount', expected.sheets.length, converted?.workbook?.sheetCount ?? actualSheets.length);
  acc.compare('workbook.name', expected.workbookName, converted?.workbook?.name);
  acc.compare('workbook.dateSystem', expected.dateSystem, converted?.workbook?.dateSystem);
  acc.compare('workbook.sourceFormat', expected.sourceFormat, converted?.workbook?.sourceFormat);
  acc.compare('metadata.conversionMode', 'workbook-json', converted?.metadata?.conversionMode);

  for (const sheet of expected.sheets) {
    const actualSheet = actualByName.get(sheet.name) || {};
    acc.compare(`${sheet.name}.index`, sheet.index, actualSheet.index);
    acc.compare(`${sheet.name}.visibility`, sheet.visibility, actualSheet.visibility || 'visible');
    acc.compare(`${sheet.name}.dimension`, sheet.dimension, actualSheet.dimension);
    acc.compare(`${sheet.name}.mergedRanges`, sheet.mergedRanges, actualSheet.mergedRanges || []);
    acc.compare(`${sheet.name}.columns`, sheet.columns, actualSheet.columns || []);
    acc.compare(`${sheet.name}.rowMetadata`, sheet.rowMetadata, actualSheet.rowMetadata || []);
    acc.compare(`${sheet.name}.metadata`, sheet.metadata, actualSheet.metadata || {});
    acc.compare(`${sheet.name}.rowCount`, sheet.rows.length, (actualSheet.rows || []).length);
    acc.compare(
      `${sheet.name}.formulaWarnings`,
      sheet.formulaWarnings,
      convertedWarnings.filter((warning) => warning?.sheet === sheet.name).length,
    );

    const actualRows = new Map((actualSheet.rows || []).map((row) => [row.index, row]));

    for (const expectedRow of sheet.rows) {
      const actualRow = actualRows.get(expectedRow.index) || {};
      acc.compare(`${sheet.name}[row ${expectedRow.index}].index`, expectedRow.index, actualRow.index);

      const actualCells = new Map((actualRow.cells || []).map((cell) => [String(cell.address).toUpperCase(), cell]));

      for (const expectedCell of expectedRow.cells) {
        const key = `${sheet.name}!${expectedCell.address}`;
        const actualCell = actualCells.get(expectedCell.address.toUpperCase()) || {};
        acc.compare(`${key}.value`, expectedCell.value, actualCell.value);
        acc.compare(`${key}.type`, expectedCell.type, actualCell.type);
        acc.compare(`${key}.formula`, expectedCell.formula, actualCell.formula);
        acc.compare(`${key}.style`, expectedCell.style, actualCell.style ?? null);
      }
    }
  }
}

/**
 * Verifies an Excel -> JSON conversion against an independent extraction of the
 * source workbook.
 */
export async function verifyExcelToJson({
  sourceFilePath,
  mode = 'normal',
  converted,
  selectedSheets = null,
  overrides = [],
  originalName = 'workbook.xlsx',
  sourceFormat = 'xlsx',
}) {
  const acc = createVerificationAccumulator();
  const checks = [];
  const errors = [];
  const warnings = [];

  try {
    const workbook = readWorkbook(sourceFilePath);
    const targetNames = sheetNamesFor(workbook, selectedSheets);
    const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);

    if (mode === 'workbook') {
      const metaByName = new Map(
        (workbook.Workbook?.Sheets || []).map((meta) => [meta.name, meta]),
      );
      const expectedSheets = targetNames.map((name) => {
        const sheet = extractWorkbookSheet(
          workbook.Sheets[name],
          overrides,
          name,
          workbook.SheetNames.indexOf(name),
          workbookVisibility(metaByName, name),
          date1904,
        );
        return sheet;
      });

      const expected = {
        workbookName: originalName,
        dateSystem: date1904 ? '1904' : '1900',
        sourceFormat,
        sheets: expectedSheets,
      };

      checks.push({ name: 'workbook_schema', passed: converted?.schemaVersion === '1.0.0' });
      checks.push({ name: 'sheet_count', passed: (converted?.sheets || []).length === expectedSheets.length });
      compareWorkbookSheets(expected, converted, acc);
    } else {
      const expectedSheets = targetNames.map((name) => ({
        name,
        ...extractNormalSheet(workbook.Sheets[name], overrides, name, date1904),
      }));

      checks.push({ name: 'sheet_count', passed: Object.keys(converted?.data || {}).length === expectedSheets.length });
      checks.push({
        name: 'formula_style_sidecars',
        passed: converted?.formulas !== null && typeof converted?.formulas === 'object'
          && converted?.styles !== null && typeof converted?.styles === 'object',
      });
      compareNormalSheets(expectedSheets, converted, acc);
    }

    if (acc.total === 0 && acc.mismatches.length === 0) {
      warnings.push('The source workbook contains no comparable cells.');
    }
  } catch (error) {
    errors.push(`Verification process failed: ${error.message}`);
    logger.error('Excel to JSON verification failed', { error: error.message });
  }

  const report = buildVerificationReport(acc, {
    sourceFormat,
    targetFormat: 'json',
    checks,
    warnings,
    errors,
  });
  logger.info('Excel to JSON verification complete', {
    mode,
    verified: report.verified,
    coveragePct: report.coveragePct,
  });
  return report;
}

// ---------------------------------------------------------------------------
// JSON -> Excel
// ---------------------------------------------------------------------------

function flattenObject(obj, prefix = '') {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      Object.assign(result, flattenObject(value, fullPath));
    } else if (Array.isArray(value)) {
      result[fullPath] = JSON.stringify(value);
    } else {
      result[fullPath] = value;
    }
  }
  return result;
}

function shapeNotesForArray(rows) {
  let nested = 0;
  let arrays = 0;

  const scan = (value, depth) => {
    if (value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      arrays += 1;
      return;
    }
    for (const entry of Object.values(value)) {
      if (entry !== null && typeof entry === 'object' && !(entry instanceof Date)) {
        if (!Array.isArray(entry) && depth > 0) nested += 1;
        scan(entry, depth + 1);
      }
    }
  };

  for (const row of rows) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      for (const value of Object.values(row)) {
        if (Array.isArray(value)) arrays += 1;
        else if (value !== null && typeof value === 'object' && !(value instanceof Date)) nested += 1;
      }
    }
  }

  const notes = [];
  if (nested > 0) {
    notes.push({
      feature: 'nested_object_flattening',
      detail: `${nested} nested object value(s) are flattened into dotted column headers.`,
      count: nested,
    });
  }
  if (arrays > 0) {
    notes.push({
      feature: 'array_serialization',
      detail: `${arrays} array value(s) are stored as JSON strings inside cells.`,
      count: arrays,
    });
  }
  return notes;
}

function buildSheetFromArray(name, rows) {
  const cells = new Map();
  const flattened = (rows || []).map((item) => (
    typeof item === 'object' && item !== null ? flattenObject(item) : { Value: item }
  ));

  if (flattened.length > 0) {
    const headerSet = new Set();
    flattened.forEach((row) => Object.keys(row).forEach((key) => headerSet.add(key)));
    const headers = [...headerSet];

    headers.forEach((header, col) => {
      cells.set(xlsx.utils.encode_cell({ r: 0, c: col }), { value: header, formula: null });
    });
    flattened.forEach((row, rowIndex) => {
      headers.forEach((header, col) => {
        const value = row[header];
        if (value !== null && value !== undefined) {
          cells.set(xlsx.utils.encode_cell({ r: rowIndex + 1, c: col }), { value, formula: null });
        }
      });
    });
  }

  return { name, cells, mergedRanges: [], notes: shapeNotesForArray(rows || []) };
}

function buildExpectedWorkbookFromJson(jsonData) {
  if (jsonData && jsonData.schemaVersion && Array.isArray(jsonData.sheets)) {
    const sheets = jsonData.sheets.map((sheetDef) => {
      const cells = new Map();
      for (const rowDef of sheetDef.rows || []) {
        for (const cellDef of rowDef.cells || []) {
          if (!cellDef.address) continue;
          const value = cellDef.value;
          const style = cellDef.style || null;
          const formula = workbookFormula({ f: cellDef.formula });
          if (value === null && !formula && !style) continue;
          cells.set(String(cellDef.address).toUpperCase(), {
            value: value ?? null,
            type: cellDef.type || 'null',
            formula,
            style,
          });
        }
      }
      return {
        name: sheetDef.name || 'Sheet1',
        structured: true,
        visibility: sheetDef.visibility || 'visible',
        columns: sheetDef.columns || [],
        rowMetadata: sheetDef.rowMetadata || [],
        cells,
        mergedRanges: (sheetDef.mergedRanges || []).map((range) => String(range).toUpperCase()),
        notes: [],
      };
    });
    return { sheets, notes: [] };
  }

  if (jsonData && typeof jsonData === 'object' && !Array.isArray(jsonData)
    && Object.values(jsonData).every((value) => Array.isArray(value))) {
    return {
      sheets: Object.entries(jsonData).map(([name, rows]) => buildSheetFromArray(name, rows)),
      notes: [],
    };
  }

  if (Array.isArray(jsonData)) {
    return { sheets: [buildSheetFromArray('Data', jsonData)], notes: [] };
  }

  if (jsonData && typeof jsonData === 'object') {
    return { sheets: [buildSheetFromArray('Data', [jsonData])], notes: [] };
  }

  const cells = new Map();
  if (jsonData !== null && jsonData !== undefined) {
    cells.set('A1', { value: jsonData, formula: null });
  }
  return { sheets: [{ name: 'Data', cells, mergedRanges: [], notes: [] }], notes: [] };
}

async function readProducedWorkbook(filePath, date1904 = false) {
  const workbook = xlsx.readFile(filePath, excelReadOptions());
  const metaByName = new Map(
    (workbook.Workbook?.Sheets || []).map((meta) => [meta.name, meta]),
  );

  return workbook.SheetNames.map((name) => {
    const worksheet = workbook.Sheets[name];
    const cells = new Map();
    if (worksheet && worksheet['!ref']) {
      const range = xlsx.utils.decode_range(worksheet['!ref']);
      for (let row = range.s.r; row <= range.e.r; row += 1) {
        for (let col = range.s.c; col <= range.e.c; col += 1) {
          const address = xlsx.utils.encode_cell({ r: row, c: col });
          const cell = worksheet[address];
          const style = extractSheetJsStyle(cell);
          if (!cell || (cell.v === undefined && !cell.f && !style)) continue;
          const { value, type } = readExcelCell(cell, { date1904 });
          cells.set(address.toUpperCase(), {
            value,
            type: type || 'null',
            formula: workbookFormula(cell),
            style,
          });
        }
      }
    }
    return {
      name,
      visibility: workbookVisibility(metaByName, name),
      columns: workbookColumns(worksheet),
      rowMetadata: workbookRowMetadata(worksheet),
      cells,
      mergedRanges: mergeRangesOf(worksheet),
    };
  });
}

/**
 * Verifies a JSON -> Excel conversion by rebuilding the expected sheet model
 * from the JSON input and comparing it to the produced workbook.
 */
export async function verifyJsonToExcel({ jsonData, outputFilePath, sourceFormat = 'json' }) {
  const acc = createVerificationAccumulator();
  const checks = [];
  const errors = [];
  const warnings = [];

  try {
    const expected = buildExpectedWorkbookFromJson(jsonData);
    const date1904 = jsonData?.workbook?.dateSystem === '1904';
    const actualSheets = await readProducedWorkbook(outputFilePath, date1904);
    const actualByName = new Map(actualSheets.map((sheet) => [sheet.name, sheet]));

    acc.compare('workbook.sheetNames', expected.sheets.map((sheet) => sheet.name), actualSheets.map((sheet) => sheet.name));
    checks.push({ name: 'sheet_count', passed: actualSheets.length === expected.sheets.length });

    let notes = [...expected.notes];
    for (const sheet of expected.sheets) {
      notes = notes.concat(sheet.notes || []);
      const actual = actualByName.get(sheet.name) || {
        cells: new Map(),
        mergedRanges: [],
        columns: [],
        rowMetadata: [],
        visibility: 'visible',
      };

      if (sheet.structured) {
        acc.compare(`${sheet.name}.visibility`, sheet.visibility, actual.visibility);
        acc.compare(`${sheet.name}.columns`, sheet.columns, actual.columns || []);
        acc.compare(`${sheet.name}.rowMetadata`, sheet.rowMetadata, actual.rowMetadata || []);
      }

      acc.compare(`${sheet.name}.cellCount`, sheet.cells.size, actual.cells.size);

      for (const [address, expectedCell] of sheet.cells) {
        const actualCell = actual.cells.get(address) || {};

        if (expectedCell.formula) {
          acc.compare(`${sheet.name}!${address}.formula`, expectedCell.formula, actualCell.formula);
        }

        // ExcelJS cannot write a formula without a cached result, so a null
        // cached value is recalculated by Excel on open; report the limitation
        // instead of comparing against the placeholder value.
        if (expectedCell.formula && expectedCell.value === null) {
          acc.unsupportedFeature(
            'formula_without_cached_value',
            `Cell ${sheet.name}!${address} has a formula with no cached result; Excel recalculates it when the file opens.`,
          );
          continue;
        }

        acc.compare(`${sheet.name}!${address}.value`, expectedCell.value, actualCell.value);
        if (sheet.structured) {
          acc.compare(`${sheet.name}!${address}.type`, expectedCell.type, actualCell.type);
          acc.compare(`${sheet.name}!${address}.style`, expectedCell.style ?? null, actualCell.style ?? null);
        }
      }

      if (sheet.mergedRanges.length > 0) {
        acc.compare(`${sheet.name}.mergedRanges`, sheet.mergedRanges, actual.mergedRanges || []);
      }
    }

    for (const note of notes) {
      acc.unsupportedFeature(note.feature, note.detail, note.count || 1);
    }
  } catch (error) {
    errors.push(`Verification process failed: ${error.message}`);
    logger.error('JSON to Excel verification failed', { error: error.message });
  }

  const report = buildVerificationReport(acc, {
    sourceFormat,
    targetFormat: 'xlsx',
    checks,
    warnings,
    errors,
  });
  logger.info('JSON to Excel verification complete', {
    verified: report.verified,
    coveragePct: report.coveragePct,
  });
  return report;
}

// ---------------------------------------------------------------------------
// Excel -> BSON
// ---------------------------------------------------------------------------

function transformBsonValue(key, value) {
  if (value === null || value === undefined) return null;

  if ((key === '_id' || key.endsWith('Id') || key.endsWith('_id'))
    && typeof value === 'string' && OBJECT_ID_PATTERN.test(value)) {
    return new ObjectId(value);
  }

  if (value instanceof Date) return value;

  if (typeof value === 'number') {
    if (!Number.isInteger(value)) return value;
    return value >= INT32_MIN && value <= INT32_MAX ? value : Long.fromNumber(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return value;
      }
    }
    return value;
  }

  return value;
}

function buildExpectedBson(workbook) {
  const expected = {};
  let rehydratedStrings = 0;

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet || !worksheet['!ref']) {
      expected[sheetName] = [];
      continue;
    }

    const rows = xlsx.utils.sheet_to_json(worksheet, { defval: null });
    expected[sheetName] = rows.map((row) => {
      const doc = {};
      for (const [key, value] of Object.entries(row)) {
        if (typeof value === 'string') {
          const trimmed = value.trim();
          if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
            rehydratedStrings += 1;
          }
        }
        doc[key] = transformBsonValue(key, value);
      }
      return doc;
    });
  }

  return { expected, rehydratedStrings };
}

/**
 * Verifies an Excel -> BSON conversion by rebuilding the expected documents
 * from the source worksheet and comparing them to the deserialised output.
 */
export async function verifyExcelToBson({ sourceFilePath, outputFilePath, sourceFormat = 'xlsx' }) {
  const acc = createVerificationAccumulator();
  const checks = [];
  const errors = [];
  const warnings = [];

  try {
    const workbook = readWorkbook(sourceFilePath, {
      cellFormula: true,
      cellDates: true,
      cellStyles: true,
      dense: false,
    });
    const { expected, rehydratedStrings } = buildExpectedBson(workbook);

    const buffer = await fs.readFile(outputFilePath);
    const actual = BSON.deserialize(buffer);

    acc.compare('bson.sheetNames', Object.keys(expected).sort(), Object.keys(actual || {}).sort());
    checks.push({ name: 'bson_deserialize', passed: actual && typeof actual === 'object' });

    for (const [sheetName, expectedRows] of Object.entries(expected)) {
      const actualRows = Array.isArray(actual?.[sheetName]) ? actual[sheetName] : [];
      acc.compare(`${sheetName}.documentCount`, expectedRows.length, actualRows.length);

      for (let index = 0; index < expectedRows.length; index += 1) {
        const expectedDoc = expectedRows[index];
        const actualDoc = actualRows[index] || {};
        acc.compare(`${sheetName}[${index}].fields`, Object.keys(expectedDoc).sort(), Object.keys(actualDoc).sort());

        for (const [key, value] of Object.entries(expectedDoc)) {
          acc.compare(`${sheetName}[${index}].${key}`, value, actualDoc[key]);
        }
      }
    }

    if (rehydratedStrings > 0) {
      acc.unsupportedFeature(
        'json_string_rehydration',
        `${rehydratedStrings} JSON-looking string cell(s) are re-parsed into embedded BSON objects/arrays.`,
        rehydratedStrings,
      );
    }
  } catch (error) {
    errors.push(`Verification process failed: ${error.message}`);
    logger.error('Excel to BSON verification failed', { error: error.message });
  }

  const report = buildVerificationReport(acc, {
    sourceFormat,
    targetFormat: 'bson',
    checks,
    warnings,
    errors,
  });
  logger.info('Excel to BSON verification complete', {
    verified: report.verified,
    coveragePct: report.coveragePct,
  });
  return report;
}

// ---------------------------------------------------------------------------
// BSON -> Excel
// ---------------------------------------------------------------------------

async function readSidecarForVerification({ sidecar, sidecarFilePath }) {
  if (sidecar) return sidecar;
  if (!sidecarFilePath) return null;
  return JSON.parse(await fs.readFile(sidecarFilePath, 'utf-8'));
}

/**
 * Verifies a BSON -> Excel conversion: the sidecar must validate against the
 * produced workbook (schema version, conversion ID, workbook hash) and every
 * source value must match the readable cell written for it.
 */
export async function verifyBsonToExcel({
  sourceFilePath,
  outputFilePath,
  sidecar,
  sidecarFilePath,
  originalName,
  expectedConversionId,
  sourceFormat = 'bson',
} = {}) {
  const acc = createVerificationAccumulator();
  const checks = [];
  const errors = [];
  const warnings = [];

  try {
    const sourceBuffer = await fs.readFile(sourceFilePath);
    const root = BSON.deserialize(sourceBuffer, { promoteValues: false, promoteBuffers: true, bsonRegExp: true });
    const expectedSheets = detectBsonSheets(root);

    const workbookBuffer = await fs.readFile(outputFilePath);
    const metadata = await readSidecarForVerification({ sidecar, sidecarFilePath });
    if (!metadata) {
      errors.push('A metadata sidecar is required to verify a BSON to Excel conversion.');
    } else {
      const validation = validateBsonSidecar(metadata, {
        workbookBuffer,
        expectedConversionId,
        expectedFileName: originalName,
      });
      checks.push({ name: 'bson_sidecar', passed: validation.valid });
      if (!validation.valid) errors.push(...validation.errors);
    }

    const workbook = readWorkbook(outputFilePath, { cellDates: false });
    const sidecarSheets = Array.isArray(metadata?.sheets) ? metadata.sheets : [];
    acc.compare(
      'bson.sheetNames',
      expectedSheets.map((sheet) => sheet.name),
      workbook.SheetNames,
    );
    acc.compare(
      'bson.sidecarSheetNames',
      expectedSheets.map((sheet) => sheet.name),
      sidecarSheets.map((sheet) => sheet.name),
    );

    for (const { name, documents } of expectedSheets) {
      const worksheet = workbook.Sheets[name];
      const matrix = worksheet && worksheet['!ref']
        ? xlsx.utils.sheet_to_json(worksheet, { header: 1, defval: null, raw: true, blankrows: true })
        : [];
      const headers = (matrix[0] || []).map((value) => (value === null ? '' : String(value)));
      const sheetMeta = sidecarSheets.find((sheet) => sheet.name === name);

      acc.compare(`${name}.columns`, sheetMeta?.columns || [], headers);

      const headerForPath = new Map(
        Object.entries(sheetMeta?.fields || {})
          .map(([header, field]) => [JSON.stringify(field?.path), header]),
      );

      for (let index = 0; index < documents.length; index += 1) {
        const leaves = collectLeaves(documents[index]);
        const metaRow = sheetMeta?.rows?.[index];
        const present = [];

        for (const { path: leafPath, value } of leaves) {
          const described = describeBsonValue(value);
          const header = headerForPath.get(JSON.stringify(leafPath)) || leafPath.join('.');
          const columnIndex = headers.indexOf(header);
          const actual = columnIndex >= 0 ? matrix[index + 1]?.[columnIndex] ?? null : null;

          acc.compare(`${name}[${index}].${header}`, described.cell, actual);
          present.push(header);

          if (described.meta) {
            acc.compare(
              `${name}[${index}].${header}.type`,
              described.meta.type,
              metaRow?.types?.[header]?.type ?? null,
            );
          }
          if (described.warning) {
            acc.unsupportedFeature(`bson_${described.type}`, described.warning, 1);
          }
        }

        if (metaRow) acc.compare(`${name}[${index}].present`, present, metaRow.present || []);
      }

      if (sheetMeta) acc.compare(`${name}.rowCount`, documents.length, sheetMeta.rows?.length ?? 0);
    }
  } catch (error) {
    errors.push(`Verification process failed: ${error.message}`);
    logger.error('BSON to Excel verification failed', { error: error.message });
  }

  const report = buildVerificationReport(acc, {
    sourceFormat,
    targetFormat: 'xlsx',
    checks,
    warnings,
    errors,
  });
  logger.info('BSON to Excel verification complete', {
    verified: report.verified,
    coveragePct: report.coveragePct,
  });
  return report;
}

// ---------------------------------------------------------------------------
// Static JavaScript extraction
// ---------------------------------------------------------------------------

/**
 * Verifies a static JS extraction: every extracted element must survive a JSON
 * round-trip unchanged and the reported element count must match.
 */
export function verifyExtractedJson({ extracted, sourceFormat = 'js', targetFormat = 'json' }) {
  const acc = createVerificationAccumulator();
  const checks = [];
  const errors = [];
  const warnings = [];

  try {
    const data = extracted?.data;
    if (data === null || data === undefined || (typeof data !== 'object')) {
      errors.push('Extraction produced no static array or object.');
    }

    let roundTrip;
    let serializable = false;
    try {
      roundTrip = JSON.parse(JSON.stringify(data));
      serializable = valuesEqual(data, roundTrip);
    } catch {
      serializable = false;
    }

    const entries = Array.isArray(data)
      ? data
      : (data && typeof data === 'object' ? Object.values(data) : []);
    const roundEntries = Array.isArray(roundTrip)
      ? roundTrip
      : (roundTrip && typeof roundTrip === 'object' ? Object.values(roundTrip) : []);

    entries.forEach((item, index) => acc.compare(`data[${index}]`, item, roundEntries[index]));
    acc.compare('recordCount', entries.length, extracted?.count);

    checks.push({ name: 'static_ast_extraction', passed: true, count: extracted?.count ?? 0 });
    checks.push({ name: 'json_round_trip', passed: serializable });
    if (!serializable) errors.push('Extracted data does not survive a JSON round-trip.');
  } catch (error) {
    errors.push(`Verification process failed: ${error.message}`);
  }

  const report = buildVerificationReport(acc, {
    sourceFormat,
    targetFormat,
    checks,
    warnings,
    errors,
  });
  logger.info('Static extraction verification complete', {
    verified: report.verified,
    coveragePct: report.coveragePct,
  });
  return report;
}
