import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { BSON } from 'bson';
import { validateUploadedFile } from '../../../backend/src/modules/file-processing/file-validation.service.js';
import { loadApp, pollJob, upload } from '../../helpers/api.js';
import { xlsxBuffer, legacyXlsBuffer, jsonBuffer } from '../../helpers/fixtures.js';

let app;
let tempDir;

beforeAll(async () => {
  app = await loadApp();
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-file-validation-'));
});

afterAll(async () => {
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

let fileCounter = 0;

async function writeTemp(buffer) {
  fileCounter += 1;
  const filePath = path.join(tempDir, `sample-${fileCounter}.bin`);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

async function check(buffer, name) {
  return validateUploadedFile(await writeTemp(buffer), name);
}

function binaryParser(response, callback) {
  const chunks = [];
  response.on('data', (chunk) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

describe('validateUploadedFile (signature + structure layers)', () => {
  it('accepts every supported format with a matching signature', async () => {
    const xlsxResult = await check(await xlsxBuffer(), 'report.xlsx');
    expect(xlsxResult).toMatchObject({ isValid: true, status: 200, detected: 'xlsx' });

    const xlsResult = await check(legacyXlsBuffer(), 'report.xls');
    expect(xlsResult).toMatchObject({ isValid: true, status: 200, detected: 'xls' });

    const jsonResult = await check(jsonBuffer(), 'records.json');
    expect(jsonResult).toMatchObject({ isValid: true, status: 200, detected: 'json' });

    const jsResult = await check(Buffer.from('const data = [1, 2];', 'utf8'), 'data.js');
    expect(jsResult).toMatchObject({ isValid: true, status: 200, detected: 'js' });

    const bsonResult = await check(BSON.serialize({ a: 1 }), 'data.bson');
    expect(bsonResult).toMatchObject({ isValid: true, status: 200, detected: 'bson' });
  });

  it('rejects unsupported extensions with 415', async () => {
    const result = await check(Buffer.from('hello'), 'notes.txt');
    expect(result).toMatchObject({ isValid: false, status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('flags renamed containers as mismatched with 415', async () => {
    const oleAsXlsx = await check(legacyXlsBuffer(), 'legacy.xlsx');
    expect(oleAsXlsx).toMatchObject({ isValid: false, status: 415, code: 'MISMATCHED_FILE_TYPE' });

    const zipAsXls = await check(await xlsxBuffer(), 'modern.xls');
    expect(zipAsXls).toMatchObject({ isValid: false, status: 415, code: 'MISMATCHED_FILE_TYPE' });

    const jsonAsXlsx = await check(jsonBuffer(), 'records.xlsx');
    expect(jsonAsXlsx).toMatchObject({ isValid: false, status: 415, code: 'MISMATCHED_FILE_TYPE' });

    const zipAsJson = await check(await xlsxBuffer(), 'records.json');
    expect(zipAsJson).toMatchObject({ isValid: false, status: 415, code: 'MISMATCHED_FILE_TYPE' });
  });

  it('rejects corrupt containers with 422', async () => {
    const truncatedZip = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('this is not a real workbook payload'),
    ]);
    const corruptXlsx = await check(truncatedZip, 'broken.xlsx');
    expect(corruptXlsx).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });

    const truncatedOle = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.from('truncated'),
    ]);
    const corruptXls = await check(truncatedOle, 'broken.xls');
    expect(corruptXls).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });

    const badJson = await check(Buffer.from('{ "a": 1, }', 'utf8'), 'broken.json');
    expect(badJson).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });

    const badBson = await check(Buffer.from([0x04, 0x00, 0x00, 0x00, 0x01]), 'broken.bson');
    expect(badBson).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });

    const binaryJs = await check(Buffer.from([0x00, 0x01, 0x02, 0x03]), 'broken.js');
    expect(binaryJs).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });

    const empty = await check(Buffer.alloc(0), 'empty.xlsx');
    expect(empty).toMatchObject({ isValid: false, status: 422, code: 'INVALID_FILE_STRUCTURE' });
  });
});

describe('upload API file verification', () => {
  it('accepts a legacy .xls upload and reports its detected format', async () => {
    const agent = request.agent(app);
    const response = await upload(agent, legacyXlsBuffer(), 'legacy.xls');

    expect(response.status).toBe(200);
    expect(response.body.file).toMatchObject({
      originalName: 'legacy.xls',
      extension: '.xls',
      detectedFormat: 'xls',
    });
    expect(response.body.file.tempId).toMatch(/^upload-[\d-]+\.xls$/);
  });

  it('rejects unsupported extensions with 415 at the multer boundary', async () => {
    const agent = request.agent(app);
    const response = await upload(agent, Buffer.from('hello'), 'notes.txt');

    expect(response.status).toBe(415);
    expect(response.body.error).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects a renamed workbook with 415', async () => {
    const agent = request.agent(app);
    const response = await upload(agent, legacyXlsBuffer(), 'renamed.xlsx');

    expect(response.status).toBe(415);
    expect(response.body.error).toBe('MISMATCHED_FILE_TYPE');
  });

  it('rejects a corrupt workbook with 422', async () => {
    const agent = request.agent(app);
    const corrupt = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('not a workbook'),
    ]);
    const response = await upload(agent, corrupt, 'corrupt.xlsx');

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('INVALID_FILE_STRUCTURE');
  });
});

describe('legacy .xls conversion pipeline', () => {
  it('converts a .xls workbook to verified Normal JSON', async () => {
    const agent = request.agent(app);
    const uploaded = await upload(agent, legacyXlsBuffer(), 'legacy.xls');
    expect(uploaded.status).toBe(200);

    const job = await agent.post('/api/converter/jobs').send({
      tempId: uploaded.body.file.tempId,
      originalName: 'legacy.xls',
      direction: 'excel-json',
      mode: 'normal',
      consentAccepted: true,
    });
    expect(job.status).toBe(202);

    const completed = await pollJob(agent, job.body.jobId);
    expect(completed.status).toBe('completed');
    expect(completed.result.verification.verified).toBe(true);
    expect(completed.result.rowCount).toBe(2);

    const file = await agent
      .get(`/api/jobs/download/${job.body.jobId}`)
      .buffer(true)
      .parse(binaryParser);
    expect(file.status).toBe(200);

    const json = JSON.parse(file.body.toString('utf8'));
    expect(json.data.Legacy).toHaveLength(2);
    expect(json.data.Legacy[0]).toMatchObject({ Name: 'Alpha', Amount: 1250, Active: true });
  });
});
