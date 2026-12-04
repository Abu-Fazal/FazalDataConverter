import ExcelJS from 'exceljs';
import { excelPartsToSerial } from '../../../../shared/modules/converter/excelDate.js';

/**
 * Flattens nested object properties into dotted paths: e.g. { address: { city: 'Delhi' } } -> { 'address.city': 'Delhi' }
 * Arrays are serialized as JSON strings per TRD §7.8.
 */
function flattenObject(obj, prefix = '') {
  const result = {};

  for (const [key, val] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;

    if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      Object.assign(result, flattenObject(val, fullPath));
    } else if (Array.isArray(val)) {
      result[fullPath] = JSON.stringify(val); // Arrays preserved as JSON text
    } else {
      result[fullPath] = val;
    }
  }

  return result;
}

const DEFAULT_DATE_FORMAT = {
  date: 'yyyy-mm-dd',
  datetime: 'yyyy-mm-dd hh:mm:ss',
  time: 'hh:mm:ss',
};

function toArgb(rgb) {
  if (typeof rgb !== 'string') return undefined;
  return rgb.length === 6 ? `FF${rgb}` : rgb;
}

function applyCellStyle(cell, style) {
  if (!style) return;

  if (style.patternType || style.fgColor || style.bgColor) {
    const fill = { type: 'pattern', pattern: style.patternType || 'solid' };
    if (style.fgColor?.rgb) fill.fgColor = { argb: toArgb(style.fgColor.rgb) };
    if (style.bgColor?.rgb) fill.bgColor = { argb: toArgb(style.bgColor.rgb) };
    cell.fill = fill;
  }

  if (style.numberFormat) cell.numFmt = style.numberFormat;
}

/** Parses the timezone-free date/time strings produced by the conversion engine. */
function parseDateText(text) {
  if (typeof text !== 'string') return null;

  const dateTime = text.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (dateTime) {
    return {
      year: Number(dateTime[1]),
      month: Number(dateTime[2]),
      day: Number(dateTime[3]),
      hour: Number(dateTime[4] || 0),
      minute: Number(dateTime[5] || 0),
      second: Number(dateTime[6] || 0),
      timeOnly: false,
    };
  }

  const time = text.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (time) {
    return {
      hour: Number(time[1]),
      minute: Number(time[2]),
      second: Number(time[3] || 0),
      timeOnly: true,
    };
  }

  return null;
}

function serialForParts(parts, date1904) {
  if (parts.timeOnly) {
    return (parts.hour * 3600 + parts.minute * 60 + parts.second) / 86400;
  }
  return excelPartsToSerial(parts, { date1904 });
}

function applyWorkbookCell(cell, cellDef, date1904) {
  const style = cellDef.style || null;
  applyCellStyle(cell, style);

  // TRD §8.8 stores the expression with a leading `=`; ExcelJS expects it without.
  const formula = typeof cellDef.formula === 'string' && cellDef.formula.trim()
    ? cellDef.formula.replace(/^=/, '')
    : null;

  if (formula) {
    if (cellDef.value === null || cellDef.value === undefined) {
      // ExcelJS always writes a cached result for formulas; a formula whose
      // cache was absent in the source will be recalculated by Excel on open.
      // The verifier reports this as a known limitation instead of hiding it.
      cell.value = { formula };
    } else {
      cell.value = { formula, result: cellDef.value };
    }
    return;
  }

  const type = cellDef.type;
  if (type === 'date' || type === 'datetime' || type === 'time') {
    const parts = parseDateText(cellDef.value);
    if (parts) {
      cell.value = serialForParts(parts, date1904);
      if (!style?.numberFormat) cell.numFmt = DEFAULT_DATE_FORMAT[type];
      return;
    }
  }

  if (type === 'null' || type === 'error') return;

  if (cellDef.value !== null && cellDef.value !== undefined) {
    cell.value = cellDef.value;
  }
}

function populateWorkbookSheet(worksheet, sheetDef, date1904) {
  worksheet.state = ['hidden', 'veryHidden'].includes(sheetDef.visibility)
    ? sheetDef.visibility
    : 'visible';

  for (const columnDef of sheetDef.columns || []) {
    if (!Number.isInteger(columnDef?.index) || columnDef.index < 0) continue;
    const column = worksheet.getColumn(columnDef.index + 1);
    if (typeof columnDef.width === 'number') column.width = columnDef.width;
    if (columnDef.hidden) column.hidden = true;
  }

  for (const rowDef of sheetDef.rowMetadata || []) {
    if (!Number.isInteger(rowDef?.index) || rowDef.index < 1) continue;
    const row = worksheet.getRow(rowDef.index);
    if (typeof rowDef.height === 'number') row.height = rowDef.height;
    if (rowDef.hidden) row.hidden = true;
  }

  for (const rowDef of sheetDef.rows || []) {
    if (!Array.isArray(rowDef?.cells)) continue;
    for (const cellDef of rowDef.cells) {
      if (!cellDef?.address) continue;
      applyWorkbookCell(worksheet.getCell(cellDef.address), cellDef, date1904);
    }
  }

  // Merging after the cells are written keeps the top-left value and lets
  // ExcelJS propagate the master style across the merged range.
  for (const range of sheetDef.mergedRanges || []) {
    try {
      worksheet.mergeCells(range);
    } catch {
      // Ranges colliding with existing merges are skipped rather than failing.
    }
  }
}

/**
 * Converts JSON data (or Workbook JSON) into a styled Excel (.xlsx) file.
 * Handles Root Array, Root Object, Multi-sheet Object, and Workbook JSON structure.
 */
export async function convertJsonToExcel(jsonData, outputPath, options = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FazalDataConverter';
  workbook.created = new Date();

  // Case A: Structured Workbook JSON format (TRD §8)
  if (jsonData && jsonData.schemaVersion && Array.isArray(jsonData.sheets)) {
    const date1904 = jsonData.workbook?.dateSystem === '1904';
    if (date1904) workbook.properties.date1904 = true;

    for (const sheetDef of jsonData.sheets) {
      const worksheet = workbook.addWorksheet(sheetDef.name || 'Sheet1');
      populateWorkbookSheet(worksheet, sheetDef, date1904);
    }
  }
  // Case B: Multi-sheet Normal Data JSON: { "Sheet1": [...], "Sheet2": [...] }
  else if (jsonData && typeof jsonData === 'object' && !Array.isArray(jsonData) && Object.values(jsonData).every((v) => Array.isArray(v))) {
    for (const [sheetName, rows] of Object.entries(jsonData)) {
      populateSheetWithArray(workbook.addWorksheet(sheetName), rows);
    }
  }
  // Case C: Root Array of objects
  else if (Array.isArray(jsonData)) {
    const worksheet = workbook.addWorksheet('Data');
    populateSheetWithArray(worksheet, jsonData);
  }
  // Case D: Single Root Object
  else if (jsonData && typeof jsonData === 'object') {
    const worksheet = workbook.addWorksheet('Data');
    populateSheetWithArray(worksheet, [jsonData]);
  }
  // Case E: Root Primitive (stored in cell A1 per TRD §7.8)
  else {
    const worksheet = workbook.addWorksheet('Data');
    worksheet.getCell('A1').value = jsonData;
  }

  await workbook.xlsx.writeFile(outputPath);
  return {
    outputPath,
    sheetCount: workbook.worksheets.length,
    sheets: workbook.worksheets.map((s) => s.name),
  };
}

/**
 * Populates a worksheet from an array of objects:
 * Creates unique column header union, flattens nested objects, applies standard header styling.
 */
function populateSheetWithArray(worksheet, arrayData) {
  if (!arrayData || arrayData.length === 0) {
    return;
  }

  const flattenedRows = arrayData.map((item) => (typeof item === 'object' && item !== null ? flattenObject(item) : { Value: item }));

  // Collect union of all unique headers across all rows
  const headerSet = new Set();
  flattenedRows.forEach((row) => {
    Object.keys(row).forEach((k) => headerSet.add(k));
  });
  const headers = Array.from(headerSet);

  // Set columns with standard width
  worksheet.columns = headers.map((h) => ({
    header: h,
    key: h,
    width: Math.max(h.length + 4, 12),
  }));

  // Style Header Row (TRD §5 Design Token Primary Soft & Dark Text)
  const headerRow = worksheet.getRow(1);
  headerRow.font = { name: 'Inter', size: 11, bold: true, color: { argb: 'FF151525' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFEEF2FF' }, // Primary Soft
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 26;

  // Add Data Rows
  flattenedRows.forEach((row) => {
    worksheet.addRow(row);
  });
}
