import xlsx from 'xlsx';
import path from 'path';
import { applyCellOverrides } from './cellOverrides.js';
import { denseRowAccessor, hasExportableStyle } from './denseWorksheet.js';
import { excelReadOptions, readExcelCell } from '../../../../shared/modules/converter/excelDate.js';
import { extractSheetJsStyle } from '../../../../shared/modules/converter/excelStyle.js';

const VISIBILITY_BY_HIDDEN = { 0: 'visible', 1: 'hidden', 2: 'veryHidden' };

function sheetVisibility(workbook, sheetName) {
  const meta = workbook.Workbook?.Sheets?.find((entry) => entry.name === sheetName);
  return VISIBILITY_BY_HIDDEN[meta?.Hidden] || 'visible';
}

/**
 * SheetJS stores the expression without the leading `=`; TRD §8.8 represents it
 * with one, so every cell formula is normalised to that form.
 */
function formulaExpression(cell) {
  if (!cell?.f) return null;
  return cell.f.startsWith('=') ? cell.f : `=${cell.f}`;
}

function sheetColumns(worksheet) {
  const columns = [];
  (worksheet['!cols'] || []).forEach((column, index) => {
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

function sheetRowMetadata(worksheet) {
  const rowMetadata = [];
  (worksheet['!rows'] || []).forEach((row, index) => {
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

function isRenderableCell(cell) {
  if (!cell) return false;
  return cell.v !== undefined || Boolean(cell.f) || hasExportableStyle(cell);
}

/**
 * Converts Excel workbook to structured Workbook JSON (TRD §7.6.B & §8).
 * Preserves schemaVersion, workbook metadata, sheet order/visibility,
 * dimensions, columns, rows, merged ranges, formulas, styles and row metadata.
 */
export function convertExcelToWorkbookJson(
  filePath,
  originalFilename = 'workbook.xlsx',
  selectedSheets = null,
  overrides = [],
) {
  const workbook = xlsx.readFile(filePath, excelReadOptions({ dense: true }));
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);

  const targetSheetNames = selectedSheets && selectedSheets.length > 0
    ? workbook.SheetNames.filter((name) => selectedSheets.includes(name))
    : workbook.SheetNames;

  const sheetsData = [];
  const warnings = [];

  for (const sheetName of targetSheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    const index = workbook.SheetNames.indexOf(sheetName);
    const visibility = sheetVisibility(workbook, sheetName);

    if (!worksheet || !worksheet['!ref']) {
      sheetsData.push({
        name: sheetName,
        index,
        visibility,
        dimension: 'A1:A1',
        columns: [],
        rows: [],
        mergedRanges: [],
        rowMetadata: [],
        metadata: {},
      });
      continue;
    }

    applyCellOverrides(worksheet, overrides, sheetName);

    const range = xlsx.utils.decode_range(worksheet['!ref']);
    const rowAt = denseRowAccessor(worksheet);
    const rows = [];

    const mergedRanges = (worksheet['!merges'] || []).map((m) => xlsx.utils.encode_range(m));

    for (let R = range.s.r; R <= range.e.r; ++R) {
      const cells = [];
      const rowCells = rowAt(R);

      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cell = rowCells?.[C];

        // TRD §8.7: keep populated, formula and formatted blank cells so the
        // workbook structure and styling survive; drop truly empty cells.
        if (!isRenderableCell(cell)) continue;

        const address = xlsx.utils.encode_cell({ r: R, c: C });
        const style = hasExportableStyle(cell) ? extractSheetJsStyle(cell) : null;
        const { value, type } = readExcelCell(cell, { date1904 });

        if (cell.f && (cell.t === 'z' || cell.v === undefined)) {
          warnings.push({
            sheet: sheetName,
            address,
            feature: 'formula_without_cached_value',
            message: 'Formula has no cached result; value is null and was not recalculated.',
          });
        }

        cells.push({
          address,
          value,
          type: type || 'null',
          formula: formulaExpression(cell),
          style,
        });
      }

      if (cells.length > 0) {
        rows.push({
          index: R + 1, // 1-based Excel row index
          cells,
        });
      }
    }

    sheetsData.push({
      name: sheetName,
      index,
      visibility,
      dimension: worksheet['!ref'],
      columns: sheetColumns(worksheet),
      rows,
      mergedRanges,
      rowMetadata: sheetRowMetadata(worksheet),
      metadata: {},
    });
  }

  const sourceFormat = path.extname(originalFilename).replace('.', '').toLowerCase();

  return {
    schemaVersion: '1.0.0', // Mandatory semver (TRD §8.2)
    workbook: {
      name: originalFilename,
      dateSystem: date1904 ? '1904' : '1900',
      sheetCount: targetSheetNames.length,
      sourceFormat,
    },
    sheets: sheetsData,
    metadata: {
      sourceFormat,
      conversionMode: 'workbook-json',
      generatedAt: new Date().toISOString(),
      converter: 'FazalDataConverter Core Engine v1.0.0',
      warnings,
    },
  };
}
