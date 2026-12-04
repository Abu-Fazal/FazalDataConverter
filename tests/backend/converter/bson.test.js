import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import {
  BSON,
  Binary,
  BSONRegExp,
  Code,
  Decimal128,
  Double,
  Int32,
  Long,
  MaxKey,
  MinKey,
  ObjectId,
  Timestamp,
} from 'bson';
import ExcelJS from 'exceljs';
import xlsx from 'xlsx';
import { convertBsonToExcel } from '../../../backend/src/modules/converter/bsonToExcel.js';
import { convertExcelToBson } from '../../../backend/src/modules/converter/excelToBson.js';
import {
  BSON_SIDECAR_SCHEMA_VERSION,
  validateBsonSidecar,
} from '../../../backend/src/modules/converter/bsonSidecar.js';
import { verifyBsonToExcel } from '../../../backend/src/modules/output-verification/output-verification.service.js';
import { excelPartsToSerial } from '../../../shared/modules/converter/excelDate.js';

const tempDirs = [];

async function tempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-bson-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

function sampleDocument() {
  return {
    _id: new ObjectId('507f1f77bcf86cd799439011'),
    name: 'Alpha',
    price: Decimal128.fromString('123.4500'),
    big: Long.fromString('9007199254740993'),
    rating: new Double(4.5),
    count: new Int32(7),
    when: new Date('2023-11-14T22:13:20.123Z'),
    blob: new Binary(Buffer.from('hello'), 2),
    ts: new Timestamp({ t: 1700000000, i: 5 }),
    pattern: new BSONRegExp('^a.c$', 'im'),
    min: new MinKey(),
    max: new MaxKey(),
    tags: ['a', new ObjectId('507f1f77bcf86cd799439012'), 1],
    address: { city: 'Delhi', zip: new Int32(110001) },
    empty: null,
  };
}

async function writeSampleBson(dir) {
  const docs = [
    sampleDocument(),
    { _id: new ObjectId('507f1f77bcf86cd799439013'), name: 'Beta' },
  ];
  const sourceFilePath = path.join(dir, 'source.bson');
  await fs.writeFile(sourceFilePath, BSON.serialize({ Sheet1: docs }));
  return sourceFilePath;
}

function readProducedWorkbook(filePath) {
  const workbook = xlsx.readFile(filePath, { cellDates: false });
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const matrix = xlsx.utils.sheet_to_json(worksheet, { header: 1, defval: null, raw: true });
  const headers = matrix[0];
  const row = (values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? null]));
  return { workbook, headers, rows: matrix.slice(1), row };
}

describe('BSON to Excel conversion + metadata sidecar', () => {
  it('flattens documents and records types, presence and workbook hash', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSampleBson(dir);
    const outputFilePath = path.join(dir, 'out.xlsx');

    const result = await convertBsonToExcel(sourceFilePath, outputFilePath, { originalFilename: 'source.bson' });

    expect(result.sheets).toEqual(['Sheet1']);
    expect(result.rowCount).toBe(2);

    const produced = readProducedWorkbook(outputFilePath);
    expect(produced.headers).toEqual(expect.arrayContaining([
      '_id', 'price', 'big', 'when', 'blob', 'ts', 'pattern', 'tags', 'address.city', 'address.zip',
    ]));
    expect(produced.headers).not.toContain('pattern.pattern');

    const dataRow = produced.row(produced.rows[0]);
    expect(dataRow._id).toBe('507f1f77bcf86cd799439011');
    expect(dataRow.price).toBe('123.4500');
    expect(dataRow.big).toBe('9007199254740993');
    expect(dataRow.when).toBeCloseTo(
      excelPartsToSerial({ year: 2023, month: 11, day: 14, hour: 22, minute: 13, second: 20, millisecond: 123 }),
      9,
    );
    expect(dataRow.blob).toBe(Buffer.from('hello').toString('base64'));
    expect(dataRow.ts).toBe('1700000000:5');
    expect(dataRow.pattern).toBe('^a.c$');

    const sheetMeta = result.sidecar.sheets[0];
    expect(result.sidecar.schemaVersion).toBe(BSON_SIDECAR_SCHEMA_VERSION);
    expect(result.sidecar.conversionId).toEqual(expect.any(String));
    expect(sheetMeta.rows[0].types.price).toEqual({ type: 'decimal128', raw: '123.4500' });
    expect(sheetMeta.rows[0].types.big).toEqual({ type: 'long', raw: '9007199254740993' });
    expect(sheetMeta.rows[0].types.when).toEqual({ type: 'date', ms: Date.parse('2023-11-14T22:13:20.123Z') });
    expect(sheetMeta.rows[0].types.blob).toEqual({ type: 'binary', subtype: 2 });
    expect(sheetMeta.rows[0].types.pattern).toEqual({ type: 'regex', pattern: '^a.c$', flags: 'im' });
    expect(sheetMeta.fields['address.city'].path).toEqual(['address', 'city']);

    // Second document lacks most fields: presence is recorded, not inferred.
    expect(sheetMeta.rows[1].present.sort()).toEqual(['_id', 'name']);
    expect(produced.row(produced.rows[1]).price).toBeNull();

    const workbookBuffer = await fs.readFile(outputFilePath);
    expect(validateBsonSidecar(result.sidecar, { workbookBuffer })).toEqual({ valid: true, errors: [] });
  });
});

describe('BSON sidecar validation', () => {
  it('rejects a mismatched workbook, conversion ID and unsupported schema version', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSampleBson(dir);
    const outputFilePath = path.join(dir, 'out.xlsx');
    const result = await convertBsonToExcel(sourceFilePath, outputFilePath);
    const workbookBuffer = await fs.readFile(outputFilePath);

    const badHash = validateBsonSidecar(
      { ...result.sidecar, workbook: { ...result.sidecar.workbook, sha256: 'deadbeef' } },
      { workbookBuffer },
    );
    expect(badHash.valid).toBe(false);
    expect(badHash.errors.join(' ')).toMatch(/Workbook hash does not match/);

    const badId = validateBsonSidecar(result.sidecar, {
      workbookBuffer,
      expectedConversionId: 'another-conversion',
    });
    expect(badId.valid).toBe(false);
    expect(badId.errors.join(' ')).toMatch(/conversion ID does not match/);

    const badVersion = validateBsonSidecar(
      { ...result.sidecar, schemaVersion: '99.0.0' },
      { workbookBuffer },
    );
    expect(badVersion.valid).toBe(false);
    expect(badVersion.errors.join(' ')).toMatch(/Unsupported metadata schema version/);

    const missing = validateBsonSidecar(null, { workbookBuffer });
    expect(missing.valid).toBe(false);
  });

  it('blocks Excel to BSON when the workbook no longer matches the sidecar', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSampleBson(dir);
    const outputFilePath = path.join(dir, 'out.xlsx');
    const result = await convertBsonToExcel(sourceFilePath, outputFilePath);

    const editedPath = path.join(dir, 'edited.xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(outputFilePath);
    workbook.worksheets[0].getCell('B2').value = 'Tampered';
    await workbook.xlsx.writeFile(editedPath);

    await expect(
      convertExcelToBson(editedPath, path.join(dir, 'out.bson'), { sidecar: result.sidecar }),
    ).rejects.toMatchObject({ code: 'ERR_SIDECAR_INVALID' });
  });
});

describe('Excel to BSON reconstruction', () => {
  it('round-trips every supported BSON type through the sidecar', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSampleBson(dir);
    const outputFilePath = path.join(dir, 'out.xlsx');
    const sidecarResult = await convertBsonToExcel(sourceFilePath, outputFilePath, { originalFilename: 'source.bson' });

    const bsonPath = path.join(dir, 'roundtrip.bson');
    const converted = await convertExcelToBson(outputFilePath, bsonPath, { sidecar: sidecarResult.sidecar });
    expect(converted.sidecarValidated).toBe(true);

    const root = BSON.deserialize(await fs.readFile(bsonPath), {
      promoteValues: false,
      promoteBuffers: true,
      bsonRegExp: true,
    });
    const doc = root.Sheet1[0];

    expect(doc._id).toBeInstanceOf(ObjectId);
    expect(doc.price._bsontype).toBe('Decimal128');
    expect(doc.price.toString()).toBe('123.4500');
    expect(doc.big._bsontype).toBe('Long');
    expect(doc.big.toString()).toBe('9007199254740993');
    expect(doc.rating._bsontype).toBe('Double');
    expect(doc.rating.value).toBe(4.5);
    expect(doc.count._bsontype).toBe('Int32');
    expect(doc.count.value).toBe(7);
    expect(doc.when.toISOString()).toBe('2023-11-14T22:13:20.123Z');
    expect(doc.blob.sub_type).toBe(2);
    expect(Buffer.from(doc.blob.buffer).toString()).toBe('hello');
    expect(doc.ts.t).toBe(1700000000);
    expect(doc.ts.i).toBe(5);
    expect(doc.pattern._bsontype).toBe('BSONRegExp');
    expect(doc.pattern.pattern).toBe('^a.c$');
    expect(doc.pattern.options).toBe('im');
    expect(doc.min._bsontype).toBe('MinKey');
    expect(doc.max._bsontype).toBe('MaxKey');
    expect(doc.address.city).toBe('Delhi');
    expect(doc.address.zip._bsontype).toBe('Int32');
    expect(doc.tags[1]).toBeInstanceOf(ObjectId);
    expect(doc.tags[2]._bsontype).toBe('Int32');
    expect(doc.empty).toBeNull();

    expect('price' in root.Sheet1[1]).toBe(false);
    expect(root.Sheet1[1].name).toBe('Beta');
  });

  it('rejects an invalid ObjectId with row, field and reason', async () => {
    const dir = await tempDir();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sheet1');
    sheet.addRow(['_id', 'name']);
    sheet.addRow(['not-an-object-id', 'Alpha']);
    sheet.addRow(['507f1f77bcf86cd799439011', 'Beta']);
    const sourceFilePath = path.join(dir, 'invalid.xlsx');
    await workbook.xlsx.writeFile(sourceFilePath);

    const outputFilePath = path.join(dir, 'invalid.bson');
    await expect(convertExcelToBson(sourceFilePath, outputFilePath)).rejects.toMatchObject({
      code: 'ERR_INVALID_OBJECT_ID',
      details: [{
        row: 2,
        field: '_id',
        value: 'not-an-object-id',
        reason: 'ObjectId must be a 24-character hexadecimal string.',
      }],
    });
    await expect(fs.access(outputFilePath)).rejects.toThrow();
  });

  it('reconstructs valid ObjectIds without a sidecar and keeps other string IDs', async () => {
    const dir = await tempDir();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sheet1');
    sheet.addRow(['_id', 'ownerId', 'label']);
    sheet.addRow(['507f1f77bcf86cd799439011', 'not-an-object-id', 'Alpha']);
    const sourceFilePath = path.join(dir, 'ids.xlsx');
    await workbook.xlsx.writeFile(sourceFilePath);

    const outputFilePath = path.join(dir, 'ids.bson');
    await convertExcelToBson(sourceFilePath, outputFilePath);
    const doc = BSON.deserialize(await fs.readFile(outputFilePath), {
      promoteValues: false,
      promoteBuffers: true,
      bsonRegExp: true,
    }).Sheet1[0];

    expect(doc._id).toBeInstanceOf(ObjectId);
    expect(doc.ownerId).toBe('not-an-object-id');
    expect(doc.label).toBe('Alpha');
  });

  it('reports unsupported JavaScript Code values without executing them', async () => {
    const dir = await tempDir();
    const sourceFilePath = path.join(dir, 'code.bson');
    await fs.writeFile(
      sourceFilePath,
      BSON.serialize({ Sheet1: [{ name: 'Alpha', script: new Code('globalThis.__ran = true;') }] }),
    );
    const outputFilePath = path.join(dir, 'code.xlsx');

    const result = await convertBsonToExcel(sourceFilePath, outputFilePath);
    expect(result.warnings).toEqual([
      expect.objectContaining({ field: 'script', feature: 'bson_unsupported' }),
    ]);

    const produced = readProducedWorkbook(outputFilePath);
    expect(produced.row(produced.rows[0]).script).toBeNull();
    expect(globalThis.__ran).toBeUndefined();
  });
});

describe('BSON to Excel verification', () => {
  it('verifies sidecar + cells and detects a tampered workbook', async () => {
    const dir = await tempDir();
    const sourceFilePath = await writeSampleBson(dir);
    const outputFilePath = path.join(dir, 'out.xlsx');
    const result = await convertBsonToExcel(sourceFilePath, outputFilePath);

    const ok = await verifyBsonToExcel({
      sourceFilePath,
      outputFilePath,
      sidecar: result.sidecar,
    });
    expect(ok.verified).toBe(true);
    expect(ok.coveragePct).toBe(100);

    const tamperedPath = path.join(dir, 'tampered.xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(outputFilePath);
    workbook.worksheets[0].getCell('B2').value = 'Tampered';
    await workbook.xlsx.writeFile(tamperedPath);

    const bad = await verifyBsonToExcel({
      sourceFilePath,
      outputFilePath: tamperedPath,
      sidecar: result.sidecar,
    });
    expect(bad.verified).toBe(false);
  });
});
