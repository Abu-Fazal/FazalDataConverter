import request from 'supertest';
import { BSON, Decimal128, ObjectId } from 'bson';
import { buildStoreZip } from '../../../backend/src/modules/converter/zipArchive.js';
import {
  validateBsonSidecar,
  sha256Hex,
} from '../../../backend/src/modules/converter/bsonSidecar.js';
import { loadApp, pollJob, upload } from '../../helpers/api.js';
import { xlsxBuffer } from '../../helpers/fixtures.js';

let app;

beforeAll(async () => {
  app = await loadApp();
});

function binaryParser(response, callback) {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

/** Minimal store-only ZIP reader used to inspect the delivered archive. */
function readStoreZip(buffer) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('ZIP end-of-central-directory record not found');

  const count = buffer.readUInt16LE(eocd + 10);
  let centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries = {};

  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(centralOffset) !== 0x02014b50) {
      throw new Error('Invalid central directory header');
    }
    const method = buffer.readUInt16LE(centralOffset + 10);
    const crc = buffer.readUInt32LE(centralOffset + 16);
    const size = buffer.readUInt32LE(centralOffset + 20);
    const nameLength = buffer.readUInt16LE(centralOffset + 28);
    const extraLength = buffer.readUInt16LE(centralOffset + 30);
    const commentLength = buffer.readUInt16LE(centralOffset + 32);
    const localOffset = buffer.readUInt32LE(centralOffset + 42);
    const name = buffer
      .subarray(centralOffset + 46, centralOffset + 46 + nameLength)
      .toString('utf8');

    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Invalid local header for ${name}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;

    entries[name] = { method, crc, data: buffer.subarray(dataStart, dataStart + size) };
    centralOffset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function sampleBson() {
  return BSON.serialize({
    Items: [
      {
        _id: new ObjectId('64b7f9a2c1d2e3f4a5b6c7d8'),
        name: 'Widget',
        price: Decimal128.fromString('19.9900'),
        active: true,
        createdAt: new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678)),
      },
    ],
  });
}

describe('ZIP packaging helper', () => {
  it('writes a store-only archive with UTF-8 names and exact entry bytes', async () => {
    const workbook = Buffer.from('workbook-bytes');
    const sidecar = Buffer.from(JSON.stringify({ schemaVersion: '1.0.0' }));

    const zip = buildStoreZip([
      { name: 'book.xlsx', data: workbook },
      { name: 'book.metadata.json', data: sidecar },
    ]);

    const entries = readStoreZip(zip);
    expect(Object.keys(entries)).toEqual(['book.xlsx', 'book.metadata.json']);
    expect(entries['book.xlsx'].method).toBe(0);
    expect(entries['book.xlsx'].data.equals(workbook)).toBe(true);
    expect(entries['book.metadata.json'].data.equals(sidecar)).toBe(true);
  });
});

describe('BSON to Excel job pipeline', () => {
  it('delivers a verified workbook + metadata sidecar inside one ZIP', async () => {
    const agent = request.agent(app);
    const uploaded = await upload(agent, sampleBson(), 'inventory.bson');
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.file.detectedFormat).toBe('bson');

    const job = await agent.post('/api/converter/jobs').send({
      tempId: uploaded.body.file.tempId,
      originalName: 'inventory.bson',
      direction: 'bson-excel',
      consentAccepted: true,
    });
    expect(job.status).toBe(202);

    const completed = await pollJob(agent, job.body.jobId);
    expect(completed.status).toBe('completed');
    expect(completed.result.verification.verified).toBe(true);
    expect(completed.result.verification.coveragePct).toBe(100);
    expect(completed.result.filename).toBe('inventory.zip');
    expect(completed.result.targetFormat).toBe('zip');
    expect(completed.result.sheets).toEqual(['Items']);
    expect(completed.result.rowCount).toBe(1);

    const file = await agent
      .get(`/api/jobs/download/${job.body.jobId}`)
      .buffer(true)
      .parse(binaryParser);
    expect(file.status).toBe(200);

    const entries = readStoreZip(file.body);
    expect(Object.keys(entries).sort()).toEqual(['inventory.metadata.json', 'inventory.xlsx']);

    const workbookEntry = entries['inventory.xlsx'];
    expect(workbookEntry.data.subarray(0, 2).toString('ascii')).toBe('PK');

    const sidecar = JSON.parse(entries['inventory.metadata.json'].data.toString('utf8'));
    expect(sidecar.schemaVersion).toBe('1.0.0');
    expect(sidecar.workbook.fileName).toBe('inventory.xlsx');
    expect(sidecar.source.fileName).toBe('inventory.bson');
    expect(sidecar.workbook.sha256).toBe(sha256Hex(workbookEntry.data));

    const validation = validateBsonSidecar(sidecar, {
      workbookBuffer: workbookEntry.data,
      expectedConversionId: sidecar.conversionId,
      expectedFileName: 'inventory.xlsx',
    });
    expect(validation.valid).toBe(true);

    const items = sidecar.sheets.find((sheet) => sheet.name === 'Items');
    expect(items.columns).toEqual(expect.arrayContaining(['_id', 'price', 'createdAt']));
    expect(items.rows[0].types._id.type).toBe('objectId');
    expect(items.rows[0].types.price).toEqual({ type: 'decimal128', raw: '19.9900' });
    expect(items.rows[0].types.createdAt).toMatchObject({ type: 'date' });
  });

  it('rejects BSON conversion for a non-BSON extension', async () => {
    const agent = request.agent(app);
    const uploaded = await upload(agent, await xlsxBuffer(), 'book.xlsx');

    const response = await agent.post('/api/converter/jobs').send({
      tempId: uploaded.body.file.tempId,
      originalName: 'book.xlsx',
      direction: 'bson-excel',
      consentAccepted: true,
    });

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('UNSUPPORTED_CONVERSION');
  });
});
