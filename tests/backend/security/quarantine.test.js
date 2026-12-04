import fs from 'node:fs/promises';
import request from 'supertest';
import { loadApp, upload } from '../../helpers/api.js';
import { detectSuspiciousFile } from '../../../backend/src/modules/file-processing/malware.service.js';
import {
  quarantineDirectory,
  sweepQuarantine,
} from '../../../backend/src/modules/storage/quarantine.service.js';
import { adminStore } from '../../../backend/src/modules/admin/adminStore.js';

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

function zipLocalHeader(name, { compressedSize = 4, uncompressedSize = 4 } = {}) {
  const nameBuffer = Buffer.from(name, 'utf8');
  const header = Buffer.alloc(30 + nameBuffer.length + compressedSize);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt32LE(0, 10);
  header.writeUInt32LE(0, 14);
  header.writeUInt32LE(compressedSize, 18);
  header.writeUInt32LE(uncompressedSize, 22);
  header.writeUInt16LE(nameBuffer.length, 26);
  header.writeUInt16LE(0, 28);
  nameBuffer.copy(header, 30);
  return header;
}

describe('malicious file heuristics', () => {
  it('flags the EICAR antivirus test signature', () => {
    const buffer = Buffer.from(`const probe = "${EICAR}";`, 'utf8');
    const result = detectSuspiciousFile({ buffer, fileName: 'probe.js' });
    expect(result.suspicious).toBe(true);
    expect(result.signals.map((signal) => signal.id)).toContain('EICAR_TEST_SIGNATURE');
  });

  it('flags an executable header disguised as a workbook', () => {
    const buffer = Buffer.from('MZ\x90\x00fake-pe-binary', 'binary');
    const result = detectSuspiciousFile({ buffer, fileName: 'report.xlsx' });
    expect(result.suspicious).toBe(true);
    expect(result.signals.map((signal) => signal.id)).toContain('PE_EXECUTABLE');
  });

  it('flags a VBA project smuggled into a non-macro workbook', () => {
    const buffer = zipLocalHeader('xl/vbaProject.bin');
    const xlsx = detectSuspiciousFile({ buffer, fileName: 'report.xlsx' });
    expect(xlsx.suspicious).toBe(true);
    expect(xlsx.signals.map((signal) => signal.id)).toContain('MACRO_IN_NON_MACRO_CONTAINER');

    const xlsm = detectSuspiciousFile({ buffer, fileName: 'report.xlsm' });
    expect(xlsm.signals.map((signal) => signal.id)).not.toContain('MACRO_IN_NON_MACRO_CONTAINER');
  });

  it('flags archive entries that try to escape the extraction root', () => {
    const buffer = zipLocalHeader('../../etc/passwd');
    const result = detectSuspiciousFile({ buffer, fileName: 'archive.xlsx' });
    expect(result.suspicious).toBe(true);
    expect(result.signals.map((signal) => signal.id)).toContain('ZIP_PATH_TRAVERSAL');
  });

  it('flags a zip-bomb expansion ratio', () => {
    const buffer = zipLocalHeader('payload.bin', {
      compressedSize: 1,
      uncompressedSize: 200 * 1024 * 1024,
    });
    const result = detectSuspiciousFile({ buffer, fileName: 'bomb.xlsx' });
    expect(result.suspicious).toBe(true);
    expect(result.signals.map((signal) => signal.id)).toContain('ZIP_BOMB_RATIO');
  });

  it('leaves ordinary text uploads untouched', () => {
    const buffer = Buffer.from(JSON.stringify({ name: 'sales', rows: [1, 2, 3] }), 'utf8');
    const result = detectSuspiciousFile({ buffer, fileName: 'sales.json' });
    expect(result.suspicious).toBe(false);
    expect(result.signals).toEqual([]);
  });
});

describe('quarantine flow', () => {
  let app;

  beforeAll(async () => {
    app = await loadApp();
  });

  it('rejects a flagged upload, logs the event and stores it in quarantine', async () => {
    const agent = request.agent(app);
    const buffer = Buffer.from(`const probe = "${EICAR}";`, 'utf8');

    const response = await upload(agent, buffer, 'eicar.js');

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('MALICIOUS_FILE_QUARANTINED');

    const event = adminStore
      .listSecurityLogs({ eventType: 'all' })
      .find((entry) => entry.eventType === 'MALICIOUS_FILE_BLOCKED' && entry.metadata?.originalName === 'eicar.js');
    expect(event).toBeTruthy();
    expect(event.outcome).toBe('Blocked & Quarantined');
    expect(event.metadata.signalIds).toContain('EICAR_TEST_SIGNATURE');

    const entries = await fs.readdir(quarantineDirectory());
    const stored = entries.find((name) => name.endsWith('-eicar.js'));
    const meta = entries.find((name) => name.endsWith('-eicar.js.meta.json'));
    expect(stored).toBeTruthy();
    expect(meta).toBeTruthy();

    const metadata = JSON.parse(await fs.readFile(`${quarantineDirectory()}/${meta}`, 'utf8'));
    expect(metadata.originalName).toBe('eicar.js');
    expect(metadata.signals.map((signal) => signal.id)).toContain('EICAR_TEST_SIGNATURE');
  });

  it('purges quarantined files once the retention window passes', async () => {
    const summary = await sweepQuarantine({ maxAgeMs: 0 });
    expect(summary.removed).toBeGreaterThanOrEqual(2);

    const entries = await fs.readdir(quarantineDirectory());
    expect(entries.some((name) => name.includes('eicar.js'))).toBe(false);
  });
});
