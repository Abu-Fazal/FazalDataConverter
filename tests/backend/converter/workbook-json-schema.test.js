import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { describe, it, expect, afterEach } from 'vitest';
import {
  formulasXlsxBuffer,
  workbookFeaturesBuffer,
  xlsxBuffer,
} from '../../helpers/fixtures.js';
import { convertExcelToWorkbookJson } from '../../../backend/src/modules/converter/excelToWorkbookJson.js';
import { verifyExcelToJson } from '../../../backend/src/modules/output-verification/output-verification.service.js';

const tempDirs = [];

async function writeFixture(buffer, name = 'fixture.xlsx') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-workbook-'));
  tempDirs.push(dir);
  const filePath = path.join(dir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

function cellAt(sheet, address) {
  for (const row of sheet.rows) {
    const match = row.cells.find((cell) => cell.address === address);
    if (match) return match;
  }
  return null;
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('Workbook JSON top-level schema (TRD §8.3–§8.4)', () => {
  it('emits schemaVersion, workbook, sheets and metadata sections', async () => {
    const filePath = await writeFixture(await xlsxBuffer(), 'students.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'students.xlsx');

    expect(converted.schemaVersion).toBe('1.0.0');
    expect(converted.workbook).toEqual({
      name: 'students.xlsx',
      dateSystem: '1900',
      sheetCount: 1,
      sourceFormat: 'xlsx',
    });
    expect(converted.sheets).toHaveLength(1);
    expect(converted.metadata.sourceFormat).toBe('xlsx');
    expect(converted.metadata.conversionMode).toBe('workbook-json');
    expect(typeof converted.metadata.generatedAt).toBe('string');
    expect(converted.metadata.warnings).toEqual([]);
  });

  it('gives every worksheet the structural fields even when empty', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Empty');
    const filePath = await writeFixture(
      Buffer.from(await workbook.xlsx.writeBuffer()),
      'empty.xlsx',
    );

    const converted = convertExcelToWorkbookJson(filePath, 'empty.xlsx');
    const [sheet] = converted.sheets;

    expect(sheet).toMatchObject({
      name: 'Empty',
      index: 0,
      visibility: 'visible',
      dimension: 'A1',
      columns: [],
      rows: [],
      mergedRanges: [],
      rowMetadata: [],
      metadata: {},
    });
  });
});

describe('Workbook JSON worksheet structure (TRD §8.5–§8.11)', () => {
  it('preserves visibility, column widths, row metadata, merges and styles', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');

    const main = converted.sheets.find((sheet) => sheet.name === 'Main');
    const hidden = converted.sheets.find((sheet) => sheet.name === 'Hidden');

    expect(main.visibility).toBe('visible');
    expect(hidden.visibility).toBe('hidden');
    expect(main.mergedRanges).toEqual(['A1:B1']);
    expect(main.columns).toEqual([
      { index: 0, width: 20 },
      { index: 1, width: 12 },
    ]);
    expect(main.rowMetadata).toEqual([
      { index: 2, height: 24 },
      { index: 3, hidden: true },
    ]);

    const title = cellAt(main, 'A1');
    expect(title).toMatchObject({
      value: 'Merged Title',
      type: 'string',
      formula: null,
      style: { patternType: 'solid', fgColor: { rgb: 'EEF2FF' } },
    });

    // The merged follower keeps the style but never duplicates the value.
    const follower = cellAt(main, 'B1');
    expect(follower.value).toBeNull();
    expect(follower.type).toBe('null');
    expect(follower.style).toEqual({ patternType: 'solid', fgColor: { rgb: 'EEF2FF' } });

    expect(cellAt(main, 'A2').style).toBeNull();
  });

  it('keeps the original zero-based sheet index when sheets are selected', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx', ['Second']);

    expect(converted.workbook.sheetCount).toBe(1);
    expect(converted.sheets.map((sheet) => sheet.name)).toEqual(['Second']);
    expect(converted.sheets[0].index).toBe(1);
  });

  it('reports number formats in the normalized style subset', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');
    const main = converted.sheets.find((sheet) => sheet.name === 'Main');

    // General is the default and is omitted from the style object (TRD §8.9
    // records only meaningful formatting).
    expect(cellAt(main, 'B2').style).toBeNull();
  });
});

describe('Workbook JSON formulas (TRD §8.8)', () => {
  it('prefixes expressions with = and nulls uncached results with a warning', async () => {
    const filePath = await writeFixture(formulasXlsxBuffer(), 'formulas.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'formulas.xlsx');
    const [sheet] = converted.sheets;

    expect(cellAt(sheet, 'C2')).toMatchObject({
      value: 5,
      type: 'number',
      formula: '=A2+B2',
    });

    expect(cellAt(sheet, 'D2')).toMatchObject({
      value: null,
      type: 'null',
      formula: '=A2*10',
    });

    expect(converted.metadata.warnings).toEqual([
      {
        sheet: 'Formulas',
        address: 'D2',
        feature: 'formula_without_cached_value',
        message: expect.any(String),
      },
    ]);
  });

  it('verifies the formula fixture including the warning count', async () => {
    const filePath = await writeFixture(formulasXlsxBuffer(), 'formulas.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'formulas.xlsx');
    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted,
      originalName: 'formulas.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.coveragePct).toBe(100);
  });
});

describe('Workbook JSON verification (TRD §8.15)', () => {
  it('verifies the extended schema without hiding structure as unsupported', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');
    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted,
      originalName: 'features.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.coveragePct).toBe(100);
    const features = report.unsupported.map((entry) => entry.feature);
    expect(features).not.toContain('hidden_sheet');
    expect(features).not.toContain('style_deep_equality');
  });

  it('fails when column metadata does not match the source', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');
    const tampered = JSON.parse(JSON.stringify(converted));
    tampered.sheets[0].columns[0].width = 99;

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted: tampered,
      originalName: 'features.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.errors.some((message) => message.includes('Main.columns'))).toBe(true);
  });

  it('fails when sheet visibility does not match the source', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');
    const tampered = JSON.parse(JSON.stringify(converted));
    const hidden = tampered.sheets.find((sheet) => sheet.name === 'Hidden');
    hidden.visibility = 'visible';

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted: tampered,
      originalName: 'features.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.errors.some((message) => message.includes('Hidden.visibility'))).toBe(true);
  });

  it('fails when a cell style is altered', async () => {
    const filePath = await writeFixture(await workbookFeaturesBuffer(), 'features.xlsx');
    const converted = convertExcelToWorkbookJson(filePath, 'features.xlsx');
    const tampered = JSON.parse(JSON.stringify(converted));
    const main = tampered.sheets.find((sheet) => sheet.name === 'Main');
    cellAt(main, 'A1').style.fgColor.rgb = 'FFFFFF';

    const report = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode: 'workbook',
      converted: tampered,
      originalName: 'features.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.errors.some((message) => message.includes('Main!A1.style'))).toBe(true);
  });
});
