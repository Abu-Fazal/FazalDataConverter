import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  BSON,
  Binary,
  BSONRegExp,
  Decimal128,
  Double,
  Int32,
  Long,
  MaxKey,
  MinKey,
  ObjectId,
  Timestamp,
} from 'bson';
import {
  xlsxBuffer,
  legacyXlsBuffer,
  datesXlsxBuffer,
  formulasXlsxBuffer,
  workbookFeaturesBuffer,
} from '../../helpers/fixtures.js';
import { convertExcelToNormalJson } from '../../../backend/src/modules/converter/excelToNormalJson.js';
import { convertExcelToWorkbookJson } from '../../../backend/src/modules/converter/excelToWorkbookJson.js';
import { convertJsonToExcel } from '../../../backend/src/modules/converter/jsonToExcel.js';
import { convertBsonToExcel } from '../../../backend/src/modules/converter/bsonToExcel.js';
import { convertExcelToBson } from '../../../backend/src/modules/converter/excelToBson.js';
import { verifyBsonToExcel } from '../../../backend/src/modules/output-verification/output-verification.service.js';

const tempDirs = [];

async function tempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-fixture-matrix-'));
  tempDirs.push(dir);
  return dir;
}

async function writeFixture(fixture) {
  const dir = await tempDir();
  const filePath = path.join(dir, fixture.fileName);
  await fs.writeFile(filePath, await fixture.build());
  return { dir, filePath };
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

/** Drops volatile metadata so two Workbook JSON payloads compare structurally. */
function structuralWorkbookJson(workbookJson) {
  return {
    schemaVersion: workbookJson.schemaVersion,
    workbook: {
      dateSystem: workbookJson.workbook.dateSystem,
      sheetCount: workbookJson.workbook.sheetCount,
    },
    sheets: workbookJson.sheets,
    metadata: {
      conversionMode: workbookJson.metadata.conversionMode,
      warnings: workbookJson.metadata.warnings,
    },
  };
}

const EXCEL_FIXTURES = [
  { name: 'plain xlsx', fileName: 'plain.xlsx', build: () => xlsxBuffer() },
  { name: 'dates 1900 system', fileName: 'dates-1900.xlsx', build: () => datesXlsxBuffer() },
  { name: 'dates 1904 system', fileName: 'dates-1904.xlsx', build: () => datesXlsxBuffer({ date1904: true }) },
  { name: 'formulas with cache gap', fileName: 'formulas.xlsx', build: () => formulasXlsxBuffer() },
  { name: 'merged/styled/hidden workbook', fileName: 'features.xlsx', build: () => workbookFeaturesBuffer() },
  { name: 'legacy biff8 .xls', fileName: 'legacy.xls', build: () => legacyXlsBuffer() },
];

describe('Excel fixture matrix: Normal Data JSON round-trip', () => {
  it.each(EXCEL_FIXTURES)('$name survives Excel -> Normal JSON -> Excel -> Normal JSON', async (fixture) => {
    const { dir, filePath } = await writeFixture(fixture);

    const first = convertExcelToNormalJson(filePath);
    const outputPath = path.join(dir, 'normal-roundtrip.xlsx');
    await convertJsonToExcel(first.data, outputPath);
    const second = convertExcelToNormalJson(outputPath);

    expect(second.data).toEqual(first.data);
  });
});

describe('Excel fixture matrix: Workbook JSON round-trip', () => {
  it.each(EXCEL_FIXTURES)('$name survives Excel -> Workbook JSON -> Excel -> Workbook JSON', async (fixture) => {
    const { dir, filePath } = await writeFixture(fixture);

    const original = convertExcelToWorkbookJson(filePath, fixture.fileName);
    const outputPath = path.join(dir, 'workbook-roundtrip.xlsx');
    await convertJsonToExcel(original, outputPath);
    const roundTripped = convertExcelToWorkbookJson(outputPath, 'workbook-roundtrip.xlsx');

    expect(structuralWorkbookJson(roundTripped)).toEqual(structuralWorkbookJson(original));
  });
});

const NORMAL_JSON_FLAT_CASES = [
  {
    name: 'scalar mix',
    rows: [
      { id: 1, name: 'Alpha', amount: 1250, active: true, note: null },
      { id: 2, name: 'Beta', amount: 87.5, active: false, note: null },
    ],
  },
  {
    name: 'unicode and symbol text',
    rows: [
      { id: 1, text: 'Hinglish — ₹1,234 · 日本語 · émoji ✅' },
      { id: 2, text: 'Café — naïve résumé' },
    ],
  },
  {
    name: 'nulls and booleans across rows',
    rows: [
      { a: null, b: true, c: false },
      { a: 1, b: null, c: true },
    ],
  },
  {
    name: '200-row scale',
    rows: Array.from({ length: 200 }, (_, index) => ({
      id: index + 1,
      label: `Row ${index + 1}`,
      active: index % 2 === 0,
      score: index * 1.5,
    })),
  },
];

describe('Normal Data JSON fixture matrix: JSON -> Excel -> JSON', () => {
  it.each(NORMAL_JSON_FLAT_CASES)('$name returns the same records', async (testCase) => {
    const dir = await tempDir();
    const outputPath = path.join(dir, 'normal-json.xlsx');

    await convertJsonToExcel(testCase.rows, outputPath);
    const roundTripped = convertExcelToNormalJson(outputPath).data;

    expect(roundTripped).toEqual({ Data: testCase.rows });
  });

  it('flattens nested objects and serialises arrays per TRD §7.8', async () => {
    const rows = [
      {
        id: 1,
        address: { city: 'Delhi', geo: { lat: 28.6139, lng: 77.209 } },
        tags: ['a', 'b'],
        matrix: [[1, 2], [3, 4]],
      },
    ];
    const dir = await tempDir();
    const outputPath = path.join(dir, 'nested.xlsx');

    await convertJsonToExcel(rows, outputPath);
    const roundTripped = convertExcelToNormalJson(outputPath).data;

    expect(roundTripped).toEqual({
      Data: [{
        id: 1,
        'address.city': 'Delhi',
        'address.geo.lat': 28.6139,
        'address.geo.lng': 77.209,
        tags: '["a","b"]',
        matrix: '[[1,2],[3,4]]',
      }],
    });
  });
});

function bsonFixtureRoot() {
  const first = {
    _id: new ObjectId('507f1f77bcf86cd799439011'),
    name: 'Alpha',
    price: Decimal128.fromString('123.4500'),
    big: Long.fromString('9007199254740993'),
    rating: new Double(4.5),
    count: new Int32(7),
    flag: true,
    when: new Date('2023-11-14T22:13:20.123Z'),
    blob: new Binary(Buffer.from('hello'), 2),
    ts: new Timestamp({ t: 1700000000, i: 5 }),
    pattern: new BSONRegExp('^a.c$', 'im'),
    min: new MinKey(),
    max: new MaxKey(),
    tags: ['a', new ObjectId('507f1f77bcf86cd799439012'), new Int32(1)],
    address: { city: 'Delhi', zip: new Int32(110001) },
    empty: null,
  };
  const sparse = {
    _id: new ObjectId('507f1f77bcf86cd799439013'),
    name: 'Beta',
    rating: new Double(1.25),
  };
  const secondSheet = {
    _id: new ObjectId('507f1f77bcf86cd799439014'),
    label: 'Gamma',
    nested: { level: new Int32(3), note: 'x' },
  };

  return { Sheet1: [first, sparse], Sheet2: [secondSheet] };
}

/** Canonical, comparable view of a BSON value tree for equality assertions. */
function normalizeBson(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return { $date: value.getTime() };
  if (value instanceof BSONRegExp) return { $regex: value.pattern, $flags: value.options };
  if (Array.isArray(value)) return value.map(normalizeBson);

  switch (value?._bsontype) {
    case 'ObjectId':
      return { $oid: value.toHexString() };
    case 'Decimal128':
      return { $decimal: value.toString() };
    case 'Long':
      return { $long: value.toString() };
    case 'Double':
      return { $double: value.value };
    case 'Int32':
      return { $int32: value.value };
    case 'Binary':
      return { $binary: Buffer.from(value.buffer).toString('base64'), $subtype: value.sub_type };
    case 'Timestamp':
      return { $timestamp: [value.t, value.i] };
    case 'MinKey':
      return { $minKey: true };
    case 'MaxKey':
      return { $maxKey: true };
    default:
      break;
  }

  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, normalizeBson(child)]),
    );
  }
  return value;
}

describe('BSON fixture matrix: BSON -> Excel -> BSON', () => {
  it('reconstructs every supported type across sheets byte-for-byte', async () => {
    const dir = await tempDir();
    const original = bsonFixtureRoot();
    const sourceFilePath = path.join(dir, 'source.bson');
    await fs.writeFile(sourceFilePath, BSON.serialize(original));

    const outputFilePath = path.join(dir, 'out.xlsx');
    const converted = await convertBsonToExcel(sourceFilePath, outputFilePath);
    expect(converted.sheets).toEqual(['Sheet1', 'Sheet2']);
    expect(converted.rowCount).toBe(3);

    const bsonPath = path.join(dir, 'reconstructed.bson');
    await convertExcelToBson(outputFilePath, bsonPath, { sidecar: converted.sidecar });

    const reconstructed = BSON.deserialize(await fs.readFile(bsonPath), {
      promoteValues: false,
      promoteBuffers: true,
      bsonRegExp: true,
    });

    expect(normalizeBson(reconstructed)).toEqual(normalizeBson(original));
  });

  it('verifies the produced workbook at full coverage', async () => {
    const dir = await tempDir();
    const sourceFilePath = path.join(dir, 'source.bson');
    await fs.writeFile(sourceFilePath, BSON.serialize(bsonFixtureRoot()));

    const outputFilePath = path.join(dir, 'out.xlsx');
    const converted = await convertBsonToExcel(sourceFilePath, outputFilePath);

    const report = await verifyBsonToExcel({
      sourceFilePath,
      outputFilePath,
      sidecar: converted.sidecar,
    });

    expect(report.verified).toBe(true);
    expect(report.coveragePct).toBe(100);
  });
});
