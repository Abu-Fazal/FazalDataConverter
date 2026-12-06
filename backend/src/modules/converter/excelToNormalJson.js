import xlsx from 'xlsx';
import { applyCellOverrides } from './cellOverrides.js';
import { denseRowAccessor, hasExportableStyle } from './denseWorksheet.js';
import { excelReadOptions, readExcelCell } from '../../../../shared/modules/converter/excelDate.js';
import { extractSheetJsStyle } from '../../../../shared/modules/converter/excelStyle.js';

function collectSidecar(sheetName, r, c, cell, formulas, styles) {
  if (!cell) return;
  const styled = hasExportableStyle(cell);
  if (!cell.f && !styled) return;

  const key = `${sheetName}!${xlsx.utils.encode_cell({ r, c })}`;
  if (cell.f) formulas[key] = cell.f;
  if (styled) {
    const style = extractSheetJsStyle(cell);
    if (style) styles[key] = style;
  }
}

/**
 * Converts Excel workbook to Normal Data JSON (TRD §7.6.A & PRD §6.2)
 * - Worksheet name becomes root key
 * - First row treated as headers
 * - Duplicate headers disambiguated (Name, Name_2)
 * - Blank headers generated (Column_X)
 * - Fully empty rows skipped
 * - Formula values taken from cached results
 * - Formulas and styling are exported as sparse `Sheet!A1` sidecar maps
 *   (PRD §6.3/§6.4/§6.9); an absent entry means null.
 */
export function convertExcelToNormalJson(filePath, selectedSheets = null, overrides = []) {
  const workbook = xlsx.readFile(filePath, excelReadOptions({ dense: true }));
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);

  const targetSheetNames = selectedSheets && selectedSheets.length > 0
    ? workbook.SheetNames.filter((name) => selectedSheets.includes(name))
    : workbook.SheetNames;

  const result = {};
  const formulas = {};
  const styles = {};

  for (const sheetName of targetSheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet || !worksheet['!ref']) {
      result[sheetName] = [];
      continue;
    }

    applyCellOverrides(worksheet, overrides, sheetName);

    const range = xlsx.utils.decode_range(worksheet['!ref']);
    const rowAt = denseRowAccessor(worksheet);
    const headers = [];
    const headerCounts = {};

    // 1. Process Header Row (First Row)
    const headerRow = rowAt(range.s.r);
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = headerRow?.[C];
      collectSidecar(sheetName, range.s.r, C, cell, formulas, styles);
      let rawHeader = cell && cell.v !== undefined ? String(cell.v).trim() : '';

      if (!rawHeader) {
        rawHeader = `Column_${C + 1}`;
      }

      if (headerCounts[rawHeader]) {
        headerCounts[rawHeader] += 1;
        headers.push(`${rawHeader}_${headerCounts[rawHeader]}`);
      } else {
        headerCounts[rawHeader] = 1;
        headers.push(rawHeader);
      }
    }

    // 2. Process Data Rows
    const rows = [];
    for (let R = range.s.r + 1; R <= range.e.r; ++R) {
      let isRowEmpty = true;
      const rowObj = {};
      const rowCells = rowAt(R);

      for (let C = range.s.c; C <= range.e.c; ++C) {
        const headerKey = headers[C - range.s.c];
        const cell = rowCells?.[C];
        collectSidecar(sheetName, R, C, cell, formulas, styles);

        let value = null;
        if (cell && cell.v !== undefined) {
          isRowEmpty = false;
          // Fast paths avoid allocating a result object per plain cell; the
          // shared reader still handles dates, errors and formula stubs.
          const cellType = cell.t;
          if (cellType === 's') {
            value = cell.v;
          } else if (cellType === 'b') {
            value = Boolean(cell.v);
          } else if (cellType === 'n' && (cell.z === undefined || cell.z === 'General')) {
            value = cell.v;
          } else {
            // Timezone-free, format-aware dates; Excel errors become null (TRD §7.3/§7.5).
            value = readExcelCell(cell, { date1904 }).value;
          }
        }

        rowObj[headerKey] = value;
      }

      // Skip fully empty rows (TRD §7.3)
      if (!isRowEmpty) {
        rows.push(rowObj);
      }
    }

    result[sheetName] = rows;
  }

  return {
    mode: 'normal',
    data: result,
    formulas,
    styles,
    sheetCount: targetSheetNames.length,
    sheets: targetSheetNames,
  };
}
