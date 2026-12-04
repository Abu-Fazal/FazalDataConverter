import { describe, it, expect, beforeEach } from 'vitest';
import { jobManager } from '../../../backend/src/core/queue/queue.manager.js';
import {
  canPersistOwner,
  jobToHistoryEntry,
  jobToRecord,
  recordToHistoryEntry,
  saveConversion,
  listRecordedEntries,
  findRecordedByJobId,
} from '../../../backend/src/modules/history/conversion.repository.js';
import {
  applyHistoryQuery,
  defaultHistoryQuery,
  paginateEntries,
  summarizeEntries,
  loadHistory,
} from '../../../backend/src/modules/history/history.service.js';

beforeEach(() => {
  jobManager.jobs.clear();
});

function sampleJob(overrides = {}) {
  return {
    id: 'job_test',
    originalFileName: 'sales.xlsx',
    fileSizeBytes: 2048,
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    status: 'completed',
    progress: 100,
    stage: 'Completed',
    tempFilePath: 'C:/tmp/source.xlsx',
    userId: '507f1f77bcf86cd799439011',
    request: { direction: 'excel-json', mode: 'normal', retryOf: null },
    result: {
      filename: 'sales-normal.json',
      sizeBytes: 1024,
      durationMs: 42,
      sheetCount: 2,
      rowCount: 10,
      cellCount: 40,
      integrityScore: 99,
      diagnostics: [{ severity: 'warning', code: 'W1' }],
      counts: { fatal: 0, recoverable: 1, warnings: 2 },
      verification: { verified: true, coveragePct: 98, warnings: [], errors: [] },
      outputPath: null,
      payload: '[]',
    },
    error: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:05.000Z',
    ...overrides,
  };
}

describe('conversion repository mappings', () => {
  it('maps a live job to the public history entry shape', () => {
    const entry = jobToHistoryEntry(sampleJob());

    expect(entry).toMatchObject({
      id: 'job_test',
      originalFileName: 'sales.xlsx',
      direction: 'excel-json',
      status: 'completed',
      durationMs: 42,
      outputFileName: 'sales-normal.json',
      outputSizeBytes: 1024,
      verification: { verified: true, coveragePct: 98 },
      diagnosticsCount: 1,
      counts: { fatal: 0, recoverable: 1, warnings: 2 },
    });
  });

  it('maps a stored document back to the same entry shape', () => {
    const doc = {
      jobId: 'job_stored',
      originalFileName: 'stored.xlsx',
      fileSizeBytes: 512,
      sourceFormat: 'xlsx',
      targetFormat: 'json',
      direction: 'excel-json',
      conversionMode: 'workbook',
      status: 'failed',
      r2OriginalKey: null,
      r2ConvertedKey: null,
      processingDurationMs: 17,
      summary: { outputFileName: null, rowCount: 3, counts: { fatal: 1 } },
      verificationReport: { verified: false, supportedCoveragePct: 0 },
      errorMessage: 'bad cell',
      retryOf: 'job_parent',
      createdAt: new Date('2026-12-01T09:00:00.000Z'),
      updatedAt: new Date('2026-12-01T09:00:09.000Z'),
    };

    const entry = recordToHistoryEntry(doc);

    expect(entry).toMatchObject({
      id: 'job_stored',
      mode: 'workbook',
      status: 'failed',
      stage: 'Failed',
      durationMs: 17,
      rowCount: 3,
      counts: { fatal: 1, recoverable: 0, warnings: 0 },
      error: 'bad cell',
      retryOf: 'job_parent',
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-01T09:00:09.000Z',
      originalAvailable: false,
      outputAvailable: false,
    });
  });

  it('normalises a job into the stored record fields', () => {
    const record = jobToRecord(sampleJob());

    expect(record).toMatchObject({
      originalFileName: 'sales.xlsx',
      direction: 'excel-json',
      conversionMode: 'normal',
      status: 'completed',
      r2OriginalKey: 'C:/tmp/source.xlsx',
      r2ConvertedKey: null,
      processingDurationMs: 42,
      verificationReport: { verified: true, supportedCoveragePct: 98 },
    });
    expect(record.summary).toMatchObject({
      outputFileName: 'sales-normal.json',
      outputSizeBytes: 1024,
      diagnosticsCount: 1,
    });
  });

  it('only persists real database-backed owners', () => {
    expect(canPersistOwner('507f1f77bcf86cd799439011')).toBe(true);
    expect(canPersistOwner('mock_mongo_user_id')).toBe(false);
    expect(canPersistOwner(null)).toBe(false);
  });

  it('returns safe fallbacks when the database is not connected', async () => {
    await expect(saveConversion(sampleJob())).resolves.toBeNull();
    await expect(listRecordedEntries('507f1f77bcf86cd799439011')).resolves.toBeNull();
    await expect(findRecordedByJobId('job_test')).resolves.toBeNull();
  });
});

describe('history queries', () => {
  const entries = [
    jobToHistoryEntry(sampleJob({ id: 'a', originalFileName: 'alpha.xlsx', createdAt: '2026-12-01T10:00:00.000Z' })),
    jobToHistoryEntry(sampleJob({ id: 'b', originalFileName: 'beta.xlsx', createdAt: '2026-12-02T10:00:00.000Z', status: 'processing', progress: 40, result: null })),
    jobToHistoryEntry(
      sampleJob({
        id: 'c',
        originalFileName: 'invoice_failed.xlsx',
        createdAt: '2026-11-30T10:00:00.000Z',
        status: 'failed',
        result: null,
        error: 'boom',
      })
    ),
  ];

  it('filters by status, including the active alias', () => {
    expect(applyHistoryQuery(entries, defaultHistoryQuery({ status: 'failed' })).map((e) => e.id)).toEqual(['c']);
    expect(applyHistoryQuery(entries, defaultHistoryQuery({ status: 'active' })).map((e) => e.id)).toEqual(['b']);
  });

  it('filters by direction and filename search', () => {
    expect(applyHistoryQuery(entries, defaultHistoryQuery({ direction: 'json-excel' }))).toEqual([]);
    expect(applyHistoryQuery(entries, defaultHistoryQuery({ search: 'INVOICE' })).map((e) => e.id)).toEqual(['c']);
  });

  it('sorts newest first by default and oldest on request', () => {
    expect(applyHistoryQuery(entries).map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(applyHistoryQuery(entries, defaultHistoryQuery({ sort: 'oldest' })).map((e) => e.id)).toEqual(['c', 'a', 'b']);
  });

  it('paginates after filtering', () => {
    const filtered = applyHistoryQuery(entries);
    expect(paginateEntries(filtered, defaultHistoryQuery({ page: 2, limit: 2 })).map((e) => e.id)).toEqual(['c']);
  });

  it('summarises counts, success rate, verification and a 7-day window', () => {
    const stats = summarizeEntries(entries, { usedBytes: 0 });

    expect(stats).toMatchObject({
      total: 3,
      completed: 1,
      failed: 1,
      active: 1,
      successRate: 33.3,
      verificationRate: 100,
    });
    expect(stats.weekly).toHaveLength(7);
    expect(stats.weekly.every((day) => typeof day.count === 'number')).toBe(true);
    expect(stats.storage).toEqual({ usedBytes: 0 });
  });

  it('serves history from the in-memory fallback while the database is down', async () => {
    jobManager.createJob('fallback-1', {
      userId: 'mock_mongo_user_id',
      originalFileName: 'fallback.xlsx',
      sourceFormat: 'xlsx',
      targetFormat: 'json',
      fileSizeBytes: 10,
      request: { direction: 'excel-json', mode: 'normal' },
    });
    jobManager.completeJob('fallback-1', {
      filename: 'fallback.json',
      sizeBytes: 5,
      verification: { verified: true, coveragePct: 100 },
      counts: { fatal: 0, recoverable: 0, warnings: 0 },
    });

    const result = await loadHistory('mock_mongo_user_id', defaultHistoryQuery({ search: 'fallback' }));

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: 'fallback-1', status: 'completed' });
    expect(result.pagination).toMatchObject({ page: 1, limit: 25, total: 1, totalPages: 1 });
    expect(result.stats.total).toBe(1);
  });
});
