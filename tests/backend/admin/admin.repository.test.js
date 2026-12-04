import { describe, it, expect } from 'vitest';
import { publicIdFor } from '../../../backend/src/modules/admin/adminStore.js';
import {
  recordToAdminJob,
  listDbUserRows,
  findDbUserByPublicId,
  loadUserDirectory,
  listDbRecordedConversions,
  findDbRecordedConversion,
  dbStorageTotals,
  isAdminDbReady,
} from '../../../backend/src/modules/admin/admin.repository.js';

const storedDoc = {
  jobId: 'job_admin_1',
  userId: '65f0000000000000000000aa',
  originalFileName: 'report.xlsx',
  fileSizeBytes: 4096,
  sourceFormat: 'xlsx',
  targetFormat: 'json',
  direction: 'excel-json',
  conversionMode: 'normal',
  status: 'completed',
  processingDurationMs: 850,
  r2OriginalKey: 'C:/tmp/report.xlsx',
  r2ConvertedKey: 'C:/tmp/report.json',
  originalDeletedAt: null,
  outputDeletedAt: null,
  summary: {
    outputFileName: 'report.json',
    outputSizeBytes: 2048,
    integrityScore: 100,
    counts: { fatal: 0, recoverable: 1, warnings: 2 },
  },
  verificationReport: {
    verified: true,
    supportedCoveragePct: 100,
    warnings: ['Date column coerced'],
    errors: ['Minor rounding on totals'],
  },
  errorMessage: null,
  retryOf: null,
  createdAt: new Date('2026-11-30T10:00:00.000Z'),
  updatedAt: new Date('2026-11-30T10:00:01.000Z'),
};

describe('admin repository mapping', () => {
  it('derives stable public ids from internal ids', () => {
    const first = publicIdFor('65f0000000000000000000aa');
    expect(first).toMatch(/^usr_[0-9a-f]{8}$/);
    expect(publicIdFor('65f0000000000000000000aa')).toBe(first);
    expect(publicIdFor('65f0000000000000000000bb')).not.toBe(first);
  });

  it('maps a stored conversion to the in-memory job shape', () => {
    const job = recordToAdminJob(storedDoc);

    expect(job).toMatchObject({
      id: 'job_admin_1',
      originalFileName: 'report.xlsx',
      status: 'completed',
      progress: 100,
      stage: 'Completed',
      userId: '65f0000000000000000000aa',
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: '2026-11-30T10:00:01.000Z',
    });
    expect(job.request).toEqual({
      direction: 'excel-json',
      mode: 'normal',
      retryOf: null,
    });
    expect(job.result).toMatchObject({
      durationMs: 850,
      filename: 'report.json',
      sizeBytes: 2048,
      outputPath: 'C:/tmp/report.json',
      integrityScore: 100,
      counts: { fatal: 0, recoverable: 1, warnings: 2 },
    });
    expect(job.result.verification).toMatchObject({ verified: true, coveragePct: 100 });
    expect(job.result.diagnostics).toHaveLength(1);
  });

  it('labels a failed stored conversion and keeps its error', () => {
    const job = recordToAdminJob({
      ...storedDoc,
      status: 'failed',
      errorMessage: 'Unsupported nested header',
      verificationReport: null,
      summary: null,
      processingDurationMs: 0,
    });

    expect(job.status).toBe('failed');
    expect(job.stage).toBe('Failed');
    expect(job.progress).toBe(0);
    expect(job.error).toBe('Unsupported nested header');
    expect(job.result).not.toBeNull();
  });

  it('returns null from every reader while the database is down', async () => {
    expect(isAdminDbReady()).toBe(false);
    await expect(listDbUserRows()).resolves.toBeNull();
    await expect(findDbUserByPublicId('usr_deadbeef')).resolves.toBeNull();
    await expect(loadUserDirectory()).resolves.toBeNull();
    await expect(listDbRecordedConversions()).resolves.toBeNull();
    await expect(findDbRecordedConversion('job_admin_1')).resolves.toBeNull();
    await expect(dbStorageTotals()).resolves.toBeNull();
  });
});
