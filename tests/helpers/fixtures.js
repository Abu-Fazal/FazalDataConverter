import ExcelJS from 'exceljs';
import xlsx from 'xlsx';

export async function xlsxBuffer({
  sheetName = 'Sheet1',
  rows = [
    ['Name', 'Amount', 'Active'],
    ['Alpha', 1250, true],
    ['Beta', 87.5, false],
  ],
} = {}) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  rows.forEach((row) => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/**
 * Date/time fixture covering date-only, datetime and time-only formats plus a
 * plain number, in either Excel date system (TRD §7.5).
 */
export async function datesXlsxBuffer({ date1904 = false } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.properties.date1904 = date1904;
  const sheet = workbook.addWorksheet('Dates');
  sheet.addRow(['DateOnly', 'DateTime', 'TimeOnly', 'Amount']);

  const row = sheet.addRow([]);
  row.getCell(1).value = new Date(Date.UTC(2026, 10, 26));
  row.getCell(1).numFmt = 'yyyy-mm-dd';
  row.getCell(2).value = new Date(Date.UTC(2026, 10, 26, 14, 30, 0));
  row.getCell(2).numFmt = 'yyyy-mm-dd hh:mm:ss';
  row.getCell(3).value = 9.5 / 24;
  row.getCell(3).numFmt = 'hh:mm:ss';
  row.getCell(4).value = 1234.5;

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/**
 * Formulas with cached results, including a formula cell with no cached value.
 * Built with SheetJS because ExcelJS always writes a `0` result; a missing
 * `<v>` element is required to exercise the null-value + warning path.
 */
export function formulasXlsxBuffer() {
  const sheet = xlsx.utils.aoa_to_sheet([['A', 'B', 'Sum', 'Uncached'], [2, 3]]);
  sheet.C2 = { t: 'n', f: 'A2+B2', v: 5 };
  sheet.D2 = { t: 'n', f: 'A2*10' };

  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, 'Formulas');
  return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

/** Multi-sheet workbook with merged, styled and hidden structure. */
export async function workbookFeaturesBuffer() {
  const workbook = new ExcelJS.Workbook();
  const main = workbook.addWorksheet('Main');
  main.addRow(['Name', 'Score']);
  main.mergeCells('A1:B1');
  main.getCell('A1').value = 'Merged Title';
  main.getCell('A1').font = { bold: true, name: 'Inter', size: 12 };
  main.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
  main.getColumn(1).width = 20;
  main.getColumn(2).width = 12;
  main.addRow(['Alpha', 10]).height = 24;
  main.addRow(['Beta', 20]).hidden = true;

  const second = workbook.addWorksheet('Second');
  second.addRow(['Key', 'Value']);
  second.addRow(['a', 1]);

  const hidden = workbook.addWorksheet('Hidden');
  hidden.state = 'hidden';
  hidden.addRow(['Secret']);
  hidden.addRow(['x']);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Legacy BIFF8/OLE2 workbook (.xls), built with SheetJS (P3.7). */
export function legacyXlsBuffer({
  sheetName = 'Legacy',
  rows = [
    ['Name', 'Amount', 'Active'],
    ['Alpha', 1250, true],
    ['Beta', 87.5, false],
  ],
} = {}) {
  const sheet = xlsx.utils.aoa_to_sheet(rows);
  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, sheet, sheetName);
  return xlsx.write(workbook, { type: 'buffer', bookType: 'biff8' });
}

export function jsonBuffer(data = [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }]) {
  return Buffer.from(JSON.stringify(data), 'utf8');
}

export const STATIC_JS_DATA = 'const data = [{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }];';

export function textBuffer(sizeBytes = 600 * 1024) {
  return Buffer.alloc(sizeBytes, 0x41);
}

export function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}