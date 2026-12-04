import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  datesXlsxBuffer,
  formulasXlsxBuffer,
  workbookFeaturesBuffer,
} from '../../helpers/fixtures.js';
import { convertExcelToNormalJson } from '../../../backend/src/modules/converter/excelToNormalJson.js';
import { convertExcelToWorkbookJson } from '../../../backend/src/modules/converter/excelToWorkbookJson.js';
import { convertJsonToExcel } from '../../../backend/src/modules/converter/jsonToExcel.js';
import { verifyJsonToExcel } from '../../../backend/src/modules/output-verification/output-verification.service.js';
import { excelPartsToSerial, excelSerialToParts } from '../../../shared/modules/converter/excelDate.js';

const tempDirs = [];

async function tempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-roundtrip-'));
  tempDirs.push(dir);
  return dir;
}

async function writeFixture(buffer, name) {
  const dir = await tempDir();
  const filePath = path.join(dir, name);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

/** Drops volatile conversion metadata so two workbook JSON payloads compare structurally. */
function stableWorkbookJson(workbookJson) {
  return {
    schemaVersion: workbookJson.schemaVersion,
    workbook: {
      dateSystem: workbookJson.workbook.dateSystem,
      sheetCount: workbookJson.workbook.sheetCount,
      sourceFormat: workbookJson.workbook.sourceFormat,
    },
    sheets: workbookJson.sheets,
    metadata: {
      conversionMode: workbookJson.metadata.conversionMode,
      warnings: workbookJson.metadata.warnings,
    },
  };
}

async function roundTripWorkbook(buffer, name) {
  const sourcePath = await writeFixture(buffer, name);
  const original = convertExcelToWorkbookJson(sourcePath, name);

  const dir = await tempDir();
  const outputPath = path.join(dir, 'roundtrip.xlsx');
  await convertJsonToExcel(original, outputPath);
  const roundTripped = convertExcelToWorkbookJson(outputPath, 'roundtrip.xlsx');

  return { original, roundTripped, outputPath, sourcePath };
}

describe('Excel serial inverse (excelPartsToSerial)', () => {
  it('round-trips date parts in both date systems', () => {
    const cases = [
      { year: 1900, month: 1, day: 1 },
      { year: 1900, month: 2, day: 28 },
      { year: 1900, month: 3, day: 1 },
      { year: 2026, month: 11, day: 26 },
    ];

    for (const parts of cases) {
      const serial1900 = excelPartsToSerial(parts);
      expect(excelSerialToParts(serial1900)).toMatchObject(parts);

      const serial1904 = excelPartsToSerial(parts, { date1904: true });
      expect(excelSerialToParts(serial1904, { date1904: true })).toMatchObject(parts);
    }
  });

  it('keeps time-of-day values as one-day fractions', () => {
    const serial = excelPartsToSerial({ year: 1899, month: 12, day: 31, hour: 9, minute: 30 });
    expect(serial).toBeCloseTo(9.5 / 24, 10);
    expect(excelSerialToParts(serial)).toMatchObject({ hour: 9, minute: 30, second: 0 });
  });
});

describe('Workbook JSON -> Excel -> Workbook JSON', () => {
  it('preserves structure, styles and cached formula results', async () => {
    const { original, roundTripped } = await roundTripWorkbook(
      await workbookFeaturesBuffer(),
      'features.xlsx',
    );

    expect(stableWorkbookJson(roundTripped)).toEqual(stableWorkbookJson(original));
  });

  it('preserves date/time values and their number formats', async () => {
    const { original, roundTripped } = await roundTripWorkbook(
      await datesXlsxBuffer(),
      'dates.xlsx',
    );

    expect(stableWorkbookJson(roundTripped)).toEqual(stableWorkbookJson(original));
  });

  it('preserves the 1904 date system', async () => {
    const { original, roundTripped } = await roundTripWorkbook(
      await datesXlsxBuffer({ date1904: true }),
      'dates1904.xlsx',
    );

    expect(roundTripped.workbook.dateSystem).toBe('1904');
    expect(stableWorkbookJson(roundTripped)).toEqual(stableWorkbookJson(original));
  });

  it('preserves formulas, including a formula with no cached result', async () => {
    const { original, roundTripped } = await roundTripWorkbook(
      formulasXlsxBuffer(),
      'formulas.xlsx',
    );

    // ExcelJS writes a placeholder cached value, but SheetJS reads it back as a
    // stub, so the conversion engine still reports null plus the warning.
    expect(stableWorkbookJson(roundTripped)).toEqual(stableWorkbookJson(original));
    expect(roundTripped.metadata.warnings).toHaveLength(1);
    expect(roundTripped.metadata.warnings[0]).toMatchObject({
      sheet: 'Formulas',
      address: 'D2',
      feature: 'formula_without_cached_value',
    });
  });
});

describe('JSON -> Excel verification (round-trip)', () => {
  it('verifies a workbook JSON round-trip at 100% coverage', async () => {
    const { original, outputPath } = await roundTripWorkbook(
      await workbookFeaturesBuffer(),
      'features.xlsx',
    );

    const report = await verifyJsonToExcel({ jsonData: original, outputFilePath: outputPath });

    expect(report.verified).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.coveragePct).toBe(100);
  });

  it('verifies date workbooks and reports the uncached-formula limitation', async () => {
    const dates = await roundTripWorkbook(await datesXlsxBuffer(), 'dates.xlsx');
    const datesReport = await verifyJsonToExcel({
      jsonData: dates.original,
      outputFilePath: dates.outputPath,
    });
    expect(datesReport.verified).toBe(true);
    expect(datesReport.coveragePct).toBe(100);

    const formulas = await roundTripWorkbook(formulasXlsxBuffer(), 'formulas.xlsx');
    const formulaReport = await verifyJsonToExcel({
      jsonData: formulas.original,
      outputFilePath: formulas.outputPath,
    });
    expect(formulaReport.verified).toBe(true);
    expect(formulaReport.unsupported.map((entry) => entry.feature)).toContain(
      'formula_without_cached_value',
    );
  });

  it('fails when the produced workbook loses a styled header cell', async () => {
    const { original, outputPath } = await roundTripWorkbook(
      await workbookFeaturesBuffer(),
      'features.xlsx',
    );
    const tampered = JSON.parse(JSON.stringify(original));
    const main = tampered.sheets.find((sheet) => sheet.name === 'Main');
    main.rows[0].cells.find((cell) => cell.address === 'A1').style = null;

    const report = await verifyJsonToExcel({ jsonData: tampered, outputFilePath: outputPath });

    expect(report.verified).toBe(false);
  });
});

describe('Normal Data JSON -> Excel -> Normal Data JSON', () => {
  it('preserves scalar records and header order', async () => {
    const rows = [
      { name: 'Alpha', amount: 1250, active: true },
      { name: 'Beta', amount: 87.5, active: false },
    ];

    const dir = await tempDir();
    const outputPath = path.join(dir, 'rows.xlsx');
    await convertJsonToExcel(rows, outputPath);
    const roundTripped = convertExcelToNormalJson(outputPath).data;

    expect(roundTripped).toEqual({ Data: rows });
  });

  it('flattens nested objects and serialises arrays per TRD §7.8', async () => {
    const rows = [{ id: 1, address: { city: 'Delhi' }, tags: ['a', 'b'] }];

    const dir = await tempDir();
    const outputPath = path.join(dir, 'nested.xlsx');
    await convertJsonToExcel(rows, outputPath);
    const roundTripped = convertExcelToNormalJson(outputPath).data;

    expect(roundTripped).toEqual({
      Data: [{ id: 1, 'address.city': 'Delhi', tags: '["a","b"]' }],
    });
  });
});
