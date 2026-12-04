import xlsx from 'xlsx';
import { applyCellOverrides } from './cellOverrides.js';
import { excelReadOptions, readExcelCell } from '../../../../shared/modules/converter/excelDate.js';
import { extractSheetJsStyle } from '../../../../shared/modules/converter/excelStyle.js';

function collectSidecar(sheetName, address, cell, formulas, styles) {
  if (!cell) return;
  const key = `${sheetName}!${address}`;
  if (cell.f) formulas[key] = cell.f;
  const style = extractSheetJsStyle(cell);
  if (style) styles[key] = style;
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
  const workbook = xlsx.readFile(filePath, excelReadOptions());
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
    const headers = [];
    const headerCounts = {};

    // 1. Process Header Row (First Row)
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cellAddress = xlsx.utils.encode_cell({ r: range.s.r, c: C });
      const cell = worksheet[cellAddress];
      collectSidecar(sheetName, cellAddress, cell, formulas, styles);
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

      for (let C = range.s.c; C <= range.e.c; ++C) {
        const headerKey = headers[C - range.s.c];
        const cellAddress = xlsx.utils.encode_cell({ r: R, c: C });
        const cell = worksheet[cellAddress];
        collectSidecar(sheetName, cellAddress, cell, formulas, styles);

        let value = null;
        if (cell && cell.v !== undefined) {
          isRowEmpty = false;
          // Timezone-free, format-aware dates; Excel errors become null (TRD §7.3/§7.5).
          value = readExcelCell(cell, { date1904 }).value;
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
