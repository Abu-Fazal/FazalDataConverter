import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { datesXlsxBuffer, formulasXlsxBuffer, workbookFeaturesBuffer } from '../../helpers/fixtures.js';
import { readFrontendFile } from '../../helpers/source.js';
import {
  classifyExcelDateFormat,
  formatExcelSerialDate,
  excelSerialToParts,
  builtinDateFormatCode,
  readExcelCell,
} from '../../../shared/modules/converter/excelDate.js';
import { convertExcelToNormalJson } from '../../../backend/src/modules/converter/excelToNormalJson.js';
import { convertExcelToWorkbookJson } from '../../../backend/src/modules/converter/excelToWorkbookJson.js';
import { inspectWorkbook } from '../../../backend/src/modules/converter/workbookInspector.js';
import { verifyExcelToJson } from '../../../backend/src/modules/output-verification/output-verification.service.js';

const tempDirs = [];

async function writeFixture(buffer, name = 'fixture.xlsx') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-dates-'));
  tempDirs.push(dir);
  const filePath = path.join(dir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('Excel number-format classification', () => {
  it('detects date-only, datetime and time-only formats', () => {
    expect(classifyExcelDateFormat('yyyy-mm-dd')).toBe('date');
    expect(classifyExcelDateFormat('mm-dd-yy')).toBe('date');
    expect(classifyExcelDateFormat('d-mmm-yy')).toBe('date');
    expect(classifyExcelDateFormat('mmm-yy')).toBe('date');
    expect(classifyExcelDateFormat('yyyy-mm-dd hh:mm:ss')).toBe('datetime');
    expect(classifyExcelDateFormat('m/d/yy h:mm')).toBe('datetime');
    expect(classifyExcelDateFormat('hh:mm:ss')).toBe('time');
    expect(classifyExcelDateFormat('h:mm AM/PM')).toBe('time');
    expect(classifyExcelDateFormat('mm:ss')).toBe('time');
    expect(classifyExcelDateFormat('[h]:mm:ss')).toBe('time');
  });

  it('ignores non-date formats, literals and decorations', () => {
    expect(classifyExcelDateFormat('General')).toBeNull();
    expect(classifyExcelDateFormat('0.00')).toBeNull();
    expect(classifyExcelDateFormat('#,##0.00')).toBeNull();
    expect(classifyExcelDateFormat('0.00%')).toBeNull();
    expect(classifyExcelDateFormat('@')).toBeNull();
    expect(classifyExcelDateFormat('0 "days"')).toBeNull();
    expect(classifyExcelDateFormat('[Red]#,##0')).toBeNull();
    expect(classifyExcelDateFormat('[$-409]h:mm AM/PM')).toBe('time');
    expect(classifyExcelDateFormat(undefined)).toBeNull();
  });

  it('maps built-in format ids to codes', () => {
    expect(builtinDateFormatCode(14)).toBe('mm-dd-yy');
    expect(builtinDateFormatCode(22)).toBe('m/d/yy h:mm');
    expect(builtinDateFormatCode(1)).toBeNull();
  });
});

describe('Excel serial date formatting', () => {
  it('renders timezone-free strings without a forced time', () => {
    expect(formatExcelSerialDate(46352, 'yyyy-mm-dd')).toEqual({ value: '2026-11-26', type: 'date' });
    expect(formatExcelSerialDate(46352.60416666667, 'yyyy-mm-dd hh:mm:ss')).toEqual({
      value: '2026-11-26T14:30:00',
      type: 'datetime',
    });
    expect(formatExcelSerialDate(9.5 / 24, 'hh:mm:ss')).toEqual({ value: '09:30:00', type: 'time' });
    expect(formatExcelSerialDate(46352, 'General')).toBeNull();
  });

  it('honours the 1904 date system', () => {
    const serial = (Date.UTC(2026, 10, 26, 14, 30, 0) - Date.UTC(1904, 0, 1)) / 86400000;
    expect(formatExcelSerialDate(serial, 'yyyy-mm-dd hh:mm:ss', { date1904: true })).toEqual({
      value: '2026-11-26T14:30:00',
      type: 'datetime',
    });
    expect(excelSerialToParts(0, { date1904: true })).toMatchObject({ year: 1904, month: 1, day: 1 });
    expect(excelSerialToParts(1)).toMatchObject({ year: 1900, month: 1, day: 1 });
  });

  it('never emits a timezone suffix or shifts the wall clock', () => {
    const result = formatExcelSerialDate(46352.60416666667, 'yyyy-mm-dd hh:mm:ss');
    expect(result.value).toBe('2026-11-26T14:30:00');
    expect(result.value).not.toMatch(/Z|[+-]\d{2}:\d{2}$/);
  });

  it('leaves non-date numbers untouched', () => {
    expect(readExcelCell({ t: 'n', v: 42.5, z: 'General' })).toEqual({
      value: 42.5,
      type: 'number',
      isDate: false,
    });
  });
});

describe('Normal Data JSON dates', () => {
  it('converts date, datetime and time cells without ISO-Z skew', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.data.Dates).toEqual([
      {
        DateOnly: '2026-11-26',
        DateTime: '2026-11-26T14:30:00',
        TimeOnly: '09:30:00',
        Amount: 1234.5,
      },
    ]);

    const serialised = JSON.stringify(converted);
    expect(serialised).not.toContain('T00:00:00');
    expect(serialised).not.toMatch(/\d{2}:\d{2}:\d{2}Z/);
  });

  it('uses the 1904 date system when the workbook declares it', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer({ date1904: true }), 'dates1904.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.data.Dates[0].DateOnly).toBe('2026-11-26');
    expect(converted.data.Dates[0].DateTime).toBe('2026-11-26T14:30:00');
    expect(converted.data.Dates[0].TimeOnly).toBe('09:30:00');
  });

  it('exposes formatted dates in the pre-conversion inspector', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const inspection = inspectWorkbook(filePath, 'dates.xlsx');

    const preview = inspection.previews.Dates.rows[0].cells;
    expect(preview[0].value).toBe('2026-11-26');
    expect(preview[0].type).toBe('date');
    expect(preview[1].value).toBe('2026-11-26T14:30:00');
    expect(preview[1].type).toBe('datetime');
    expect(preview[2].value).toBe('09:30:00');
    expect(preview[2].type).toBe('time');
  });
});

describe('Workbook JSON dates', () => {
  it('reports date/time types with timezone-free values', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'dates.xlsx');
    const cells = converted.sheets[0].rows[1].cells;

    expect(cells.map((cell) => [cell.address, cell.value, cell.type])).toEqual([
      ['A2', '2026-11-26', 'date'],
      ['B2', '2026-11-26T14:30:00', 'datetime'],
      ['C2', '09:30:00', 'time'],
      ['D2', 1234.5, 'number'],
    ]);
  });

  it('reports the 1904 date system and matching values', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer({ date1904: true }), 'dates1904.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'dates1904.xlsx');

    expect(converted.workbook.dateSystem).toBe('1904');
    expect(converted.sheets[0].rows[1].cells[0].value).toBe('2026-11-26');
  });
});

describe('verification of date workbooks', () => {
  it('passes normal mode at 100% coverage', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'normal',
      converted,
      originalName: 'dates.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);
  });

  it('passes workbook mode at 100% coverage', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'dates.xlsx');

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted,
      originalName: 'dates.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.coveragePct).toBe(100);
  });
});

describe('formulas and workbook structure', () => {
  it('uses cached formula results and preserves the expression', async () => {
    const filePath = await writeFixture(await formulasXlsxBuffer(), 'formulas.xlsx');
    const normal = convertExcelToNormalJson(filePath);
    expect(normal.data.Formulas[0].Sum).toBe(5);

    const workbook = convertExcelToWorkbookJson(filePath, 'formulas.xlsx');
    const sumCell = workbook.sheets[0].rows[1].cells.find((cell) => cell.address === 'C2');
    expect(sumCell.value).toBe(5);
    expect(sumCell.formula).toBe('=A2+B2');
  });

  it('keeps merged ranges and sheet order', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');

    expect(converted.sheets.map((sheet) => sheet.name)).toEqual(['Main', 'Second', 'Hidden']);
    expect(converted.sheets[0].mergedRanges).toContain('A1:B1');
    expect(converted.sheets[0].rows[0].cells[0].style).toBeTruthy();
  });
});

describe('browser fallback date parity', () => {
  it('reads number formats from styles.xml and applies the shared formatter', () => {
    const source = readFrontendFile('src/modules/converter/converter.browserFallback.js');

    expect(source).toContain("readEntry(zip, 'xl/styles.xml')");
    expect(source).toContain('buildStyleFormats');
    expect(source).toContain('formatExcelSerialDate');
    expect(source).toContain('readDate1904');
    expect(source).toMatch(/readCellValue\(cellNode, sharedStrings, styleFormats, date1904\)/);
  });
});
