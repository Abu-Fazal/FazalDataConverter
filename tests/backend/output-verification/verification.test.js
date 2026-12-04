import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { BSON, ObjectId, Long } from 'bson';
import { xlsxBuffer } from '../../helpers/fixtures.js';
import {
  canonicalize,
  valuesEqual,
  createVerificationAccumulator,
  buildVerificationReport,
} from '../../../backend/src/modules/output-verification/output-verification.utils.js';
import {
  verifyExcelToJson,
  verifyJsonToExcel,
  verifyExcelToBson,
  verifyExtractedJson,
} from '../../../backend/src/modules/output-verification/output-verification.service.js';
import { convertExcelToNormalJson } from '../../../backend/src/modules/converter/excelToNormalJson.js';
import { convertExcelToWorkbookJson } from '../../../backend/src/modules/converter/excelToWorkbookJson.js';
import { convertJsonToExcel } from '../../../backend/src/modules/converter/jsonToExcel.js';
import { convertExcelToBson } from '../../../backend/src/modules/converter/excelToBson.js';

const tempDirs = [];

async function tempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-verify-'));
  tempDirs.push(dir);
  return dir;
}

async function writeSourceXlsx(dir) {
  const filePath = path.join(dir, 'source.xlsx');
  await fs.writeFile(filePath, await xlsxBuffer());
  return filePath;
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe('verification value canonicalisation', () => {
  it('treats equivalent dates, ObjectIds and key orders as equal', () => {
    expect(valuesEqual(new Date('2020-01-01T00:00:00Z'), new Date('2020-01-01T00:00:00Z'))).toBe(true);
    const hex = '507f1f77bcf86cd799439011';
    expect(valuesEqual(new ObjectId(hex), new ObjectId(hex))).toBe(true);
    expect(valuesEqual([1, { b: 2, a: 1 }], [1, { a: 1, b: 2 }])).toBe(true);
    expect(valuesEqual(null, undefined)).toBe(true);
  });

  it('keeps distinct types and values apart', () => {
    expect(valuesEqual(Long.fromNumber(5), 5)).toBe(false);
    expect(valuesEqual('1', 1)).toBe(false);
    expect(valuesEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(canonicalize(new ObjectId('507f1f77bcf86cd799439011'))).toEqual({
      __t: 'objectId',
      v: '507f1f77bcf86cd799439011',
    });
  });
});

describe('verification report assembly', () => {
  it('computes real coverage from compared elements', () => {
    const acc = createVerificationAccumulator();
    acc.compare('a', 1, 1);
    acc.compare('b', 2, 2);
    acc.compare('c', 3, 99);

    const report = buildVerificationReport(acc, { sourceFormat: 'xlsx', targetFormat: 'json' });
    expect(report.verified).toBe(false);
    expect(report.totalElements).toBe(3);
    expect(report.matchedElements).toBe(2);
    expect(report.coveragePct).toBeCloseTo(66.67, 1);
    expect(report.errors[0]).toContain('Mismatch at c');
  });

  it('passes with 100% coverage when everything matches', () => {
    const acc = createVerificationAccumulator();
    acc.compare('a', 'x', 'x');
    acc.unsupportedFeature('merged_cells', 'one merged range', 1);

    const report = buildVerificationReport(acc, { sourceFormat: 'xlsx', targetFormat: 'json' });
    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);
    expect(report.unsupported).toHaveLength(1);
  });
});

describe('Excel to JSON verification', () => {
  it('verifies a faithful normal-mode conversion', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSourceXlsx(dir);
    const converted = convertExcelToNormalJson(sourceFilePath, null, []);

    const report = await verifyExcelToJson({
      sourceFilePath,
      mode: 'normal',
      converted,
      originalName: 'source.xlsx',
    });

    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);
    expect(report.totalElements).toBeGreaterThan(0);
  });

  it('flags a tampered normal-mode object as unverified', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSourceXlsx(dir);
    const converted = convertExcelToNormalJson(sourceFilePath, null, []);
    const tampered = JSON.parse(JSON.stringify(converted));
    tampered.data.Sheet1[0].Name = 'Tampered';

    const report = await verifyExcelToJson({
      sourceFilePath,
      mode: 'normal',
      converted: tampered,
      originalName: 'source.xlsx',
    });

    expect(report.verified).toBe(false);
    expect(report.coveragePct).toBeLessThan(100);
    expect(report.errors.some((message) => message.includes('Mismatch'))).toBe(true);
  });

  it('verifies workbook mode and detects a changed cell', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSourceXlsx(dir);
    const converted = convertExcelToWorkbookJson(sourceFilePath, 'source.xlsx', null, []);

    const ok = await verifyExcelToJson({
      sourceFilePath,
      mode: 'workbook',
      converted,
      originalName: 'source.xlsx',
    });
    expect(ok.verified).toBe(true);
    expect(ok.coveragePct).toBe(100);

    const tampered = JSON.parse(JSON.stringify(converted));
    tampered.sheets[0].rows[0].cells[0].value = 'Changed';
    const bad = await verifyExcelToJson({
      sourceFilePath,
      mode: 'workbook',
      converted: tampered,
      originalName: 'source.xlsx',
    });
    expect(bad.verified).toBe(false);
  });
});

describe('JSON to Excel verification', () => {
  it('verifies the produced workbook against the JSON model', async () => {
    const dir = await tempDir();
    const outputFilePath = path.join(dir, 'out.xlsx');
    const jsonData = [
      { id: 1, name: 'Alpha', active: true },
      { id: 2, name: 'Beta', active: false },
    ];
    await convertJsonToExcel(jsonData, outputFilePath);

    const report = await verifyJsonToExcel({ jsonData, outputFilePath });
    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);

    const bad = await verifyJsonToExcel({
      jsonData: [{ id: 1, name: 'Zeta' }],
      outputFilePath,
    });
    expect(bad.verified).toBe(false);
  });
});

describe('Excel to BSON verification', () => {
  it('verifies BSON documents and detects tampered output', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSourceXlsx(dir);
    const outputFilePath = path.join(dir, 'out.bson');
    await convertExcelToBson(sourceFilePath, outputFilePath);

    const ok = await verifyExcelToBson({ sourceFilePath, outputFilePath });
    expect(ok.verified).toBe(true);
    expect(ok.coveragePct).toBe(100);

    const docs = BSON.deserialize(await fs.readFile(outputFilePath));
    docs.Sheet1[0].Name = 'Tampered';
    await fs.writeFile(outputFilePath, BSON.serialize(docs));

    const bad = await verifyExcelToBson({ sourceFilePath, outputFilePath });
    expect(bad.verified).toBe(false);
  });
});

describe('static extraction verification', () => {
  it('verifies a serialisable extraction and rejects a wrong count', () => {
    const extracted = { data: [{ a: 1 }, { a: 2 }], type: 'array', count: 2 };

    const ok = verifyExtractedJson({ extracted });
    expect(ok.verified).toBe(true);
    expect(ok.coveragePct).toBe(100);

    const bad = verifyExtractedJson({ extracted: { ...extracted, count: 9 } });
    expect(bad.verified).toBe(false);
  });
});
