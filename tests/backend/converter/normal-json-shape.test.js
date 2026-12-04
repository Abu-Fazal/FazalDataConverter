import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { xlsxBuffer, datesXlsxBuffer, formulasXlsxBuffer, workbookFeaturesBuffer } from '../../helpers/fixtures.js';
import { readFrontendFile } from '../../helpers/source.js';
import { convertExcelToNormalJson } from '../../../backend/src/modules/converter/excelToNormalJson.js';
import { verifyExcelToJson } from '../../../backend/src/modules/output-verification/output-verification.service.js';
import { normalizeCellStyle, extractSheetJsStyle } from '../../../shared/modules/converter/excelStyle.js';

const tempDirs = [];

async function writeFixture(buffer, name = 'fixture.xlsx') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-normal-shape-'));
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

describe('Normal Data JSON sidecar shape', () => {
  it('always emits formula and style containers, empty when absent', async () => {
    const filePath = await writeFixture(await xlsxBuffer(), 'plain.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.formulas).toEqual({});
    expect(converted.styles).toEqual({});
    expect(converted.mode).toBe('normal');
    expect(Array.isArray(converted.data.Sheet1)).toBe(true);
  });

  it('maps formula expressions by Sheet!A1 while keeping scalar records', async () => {
    const filePath = await writeFixture(await formulasXlsxBuffer(), 'formulas.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.data.Formulas).toEqual([
      { A: 2, B: 3, Sum: 5, Uncached: null },
    ]);
    expect(converted.formulas).toEqual({
      'Formulas!C2': 'A2+B2',
      'Formulas!D2': 'A2*10',
    });
    expect(converted.styles).toEqual({});
  });

  it('exports supported styling for the header cell only', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.styles['Main!A1']).toEqual({
      patternType: 'solid',
      fgColor: { rgb: 'EEF2FF' },
    });
    // ExcelJS carries the merged cell's fill onto both anchor cells.
    expect(converted.styles['Main!B1']).toEqual({
      patternType: 'solid',
      fgColor: { rgb: 'EEF2FF' },
    });
    expect(converted.styles['Main!A2']).toBeUndefined();
    expect(converted.formulas).toEqual({});
  });

  it('records number formats for date, datetime and time cells', async () => {
    const filePath = await writeFixture(await datesXlsxBuffer(), 'dates.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    expect(converted.styles['Dates!A2']).toEqual({ numberFormat: 'yyyy-mm-dd' });
    expect(converted.styles['Dates!B2']).toEqual({ numberFormat: 'yyyy-mm-dd hh:mm:ss' });
    expect(converted.styles['Dates!C2']).toEqual({ numberFormat: 'hh:mm:ss' });
    expect(converted.styles['Dates!D2']).toBeUndefined();
  });

  it('limits the sidecar to selected sheets', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToNormalJson(filePath, ['Second']);

    expect(Object.keys(converted.data)).toEqual(['Second']);
    expect(converted.formulas).toEqual({});
    expect(converted.styles).toEqual({});
  });
});

describe('style normalisation', () => {
  it('drops empty fills and the General number format', () => {
    expect(normalizeCellStyle({ patternType: 'none', numberFormat: 'General' })).toBeNull();
    expect(normalizeCellStyle({})).toBeNull();
    expect(normalizeCellStyle({ patternType: 'solid', fgColor: { rgb: 'FFEEF2FF' } })).toEqual({
      patternType: 'solid',
      fgColor: { rgb: 'EEF2FF' },
    });
  });

  it('extracts a sidecar entry from a SheetJS cell object', () => {
    expect(extractSheetJsStyle({ s: { patternType: 'none' }, z: 'General' })).toBeNull();
    expect(extractSheetJsStyle({ s: { patternType: 'none' }, z: '0.00' })).toEqual({ numberFormat: '0.00' });
  });
});

describe('verification of the formula/style sidecar', () => {
  it('verifies formulas and reports uncached formula values as unsupported', async () => {
    const filePath = await writeFixture(await formulasXlsxBuffer(), 'formulas.xlsx');
    const converted = convertExcelToNormalJson(filePath);

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'normal',
      converted,
      originalName: 'formulas.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);
    expect(report.checks.find((check) => check.name === 'formula_style_sidecars')?.passed).toBe(true);
    expect(report.unsupported.map((item) => item.feature)).toContain('formula_without_cached_value');
  });

  it('fails when a formula expression is tampered with', async () => {
    const filePath = await writeFixture(await formulasXlsxBuffer(), 'formulas.xlsx');
    const converted = JSON.parse(JSON.stringify(convertExcelToNormalJson(filePath)));
    converted.formulas['Formulas!C2'] = 'A2*B2';

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'normal',
      converted,
      originalName: 'formulas.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.errors.some((message) => message.includes('Formulas.formulas'))).toBe(true);
  });

  it('fails when a styling entry is tampered with', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = JSON.parse(JSON.stringify(convertExcelToNormalJson(filePath)));
    converted.styles['Main!A1'] = { patternType: 'solid', fgColor: { rgb: '000000' } };

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'normal',
      converted,
      originalName: 'features.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.errors.some((message) => message.includes('Main.styles'))).toBe(true);
  });
});

describe('browser fallback sidecar parity', () => {
  it('builds the same formula/style containers from raw XLSX XML', () => {
    const source = readFrontendFile('src/modules/converter/converter.browserFallback.js');

    expect(source).toContain(
      "import { normalizeCellStyle } from '../../../../shared/modules/converter/excelStyle.js'",
    );
    expect(source).toContain('buildStyleDescriptors');
    expect(source).toContain('readCellFormula');
    expect(source).toMatch(/const formulas = \{\};/);
    expect(source).toMatch(/const styles = \{\};/);
    expect(source).toMatch(/formulas,\s*\n\s*styles,/);
  });
});
