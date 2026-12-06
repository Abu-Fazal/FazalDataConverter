import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { config } from '../../core/config/backend.config.js';
import { logger } from '../../core/logger/logger.service.js';
import { purgeTempFile } from '../storage/cleanup.service.js';
import {
  verifyExcelToJson,
  verifyJsonToExcel,
  verifyExcelToBson,
  verifyBsonToExcel,
  verifyExtractedJson,
} from '../output-verification/output-verification.service.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault } from '../storage/storage.service.js';
import { saveFileRecord } from '../storage/file.repository.js';
import { persistJob } from '../history/history.service.js';
import { userUsage } from '../history/capacity.service.js';
import { isDbReady } from '../history/conversion.repository.js';
import { remoteStorageEnabled, persistOutputObject } from '../storage/output-storage.service.js';
import { convertExcelToNormalJson } from './excelToNormalJson.js';
import { convertExcelToWorkbookJson } from './excelToWorkbookJson.js';
import { writeJsonToFile } from './streamingJson.js';
import { convertJsonToExcel } from './jsonToExcel.js';
import { convertExcelToBson } from './excelToBson.js';
import { convertBsonToExcel } from './bsonToExcel.js';
import { buildStoreZip } from './zipArchive.js';
import { extractStaticJsData } from './jsStaticExtractor.js';
import { validateWorkbook, validateJsonInput } from './validationEngine.js';

const PREVIEW_CHAR_LIMIT = 6000;
// Vercel caps this function at 60 s (vercel.json). Leave headroom so a timed-out
// job can be marked failed and persisted before the platform kills the process.
const SERVERLESS_FUNCTION_MAX_MS = 60_000;
const SERVERLESS_TIMEOUT_HEADROOM_MS = 5_000;
const inFlightJobs = new Set();

/** Effective execution timeout: configured limit, capped on serverless. */
export function resolveExecutionTimeoutMs({
  isServerless = config.isServerless,
  configuredSeconds = config.jobTimeoutSeconds,
} = {}) {
  const configuredMs = Math.max(1, Number(configuredSeconds) || 1) * 1000;
  return isServerless
    ? Math.min(configuredMs, SERVERLESS_FUNCTION_MAX_MS - SERVERLESS_TIMEOUT_HEADROOM_MS)
    : configuredMs;
}

/** True once a job has been cancelled, failed or completed (or has vanished). */
function jobHasStopped(jobId) {
  const job = jobManager.getJob(jobId);
  return !job || job.status !== 'processing';
}

/**
 * Runs `execute` with a hard time limit. On timeout the job is failed durably
 * with ERR_JOB_TIMEOUT; the still-running executor will hit the stopped checks
 * at its next stage boundary and discard any partial output.
 */
export async function executeWithTimeout(jobId, execute, timeoutMs = resolveExecutionTimeoutMs()) {
  let timer;
  try {
    await Promise.race([
      execute(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(
            `The conversion exceeded the ${Math.round(timeoutMs / 1000)}s time limit.`,
          );
          error.code = 'ERR_JOB_TIMEOUT';
          reject(error);
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } catch (error) {
    if (error?.code !== 'ERR_JOB_TIMEOUT') throw error;

    const job = jobManager.getJob(jobId);
    if (job && !['completed', 'failed', 'cancelled'].includes(job.status)) {
      const startedAt = job.startedAt ? new Date(job.startedAt).getTime() : Date.now();
      jobManager.failJob(jobId, error.message, {
        direction: job.request?.direction,
        mode: job.request?.mode,
        targetFormat: job.request?.targetFormat,
        diagnostics: [
          {
            severity: 'fatal',
            code: 'ERR_JOB_TIMEOUT',
            detail: error.message,
            resolution: 'Retry with a smaller file or when the server is less busy.',
          },
        ],
        counts: { totalElements: 0, fatal: 1, recoverable: 0, warnings: 0 },
        integrityScore: 0,
        durationMs: Date.now() - startedAt,
      });
      await persistJob(jobManager.getJob(jobId));
    }
    logger.error('Async conversion timed out', { jobId, timeoutMs });
  } finally {
    clearTimeout(timer);
  }
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 15));
}

function truncatePreview(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (!text) return '';
  return text.length > PREVIEW_CHAR_LIMIT
    ? `${text.slice(0, PREVIEW_CHAR_LIMIT)}\n...`
    : text;
}

function baseName(filename) {
  return path.basename(filename, path.extname(filename));
}

/**
 * Advances the in-memory state machine and snapshots it to Mongo so the last
 * known progress/stage survives an invocation or restart (P5.1).
 */
async function advance(jobId, progress, stage) {
  jobManager.updateProgress(jobId, progress, stage);
  await persistJob(jobManager.getJob(jobId));
}

function countRowsFromJsonData(data) {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') {
    if (Array.isArray(data.sheets)) {
      return data.sheets.reduce((sum, sheet) => sum + (sheet.rows?.length || 0), 0);
    }
    return Object.values(data).reduce((sum, value) => sum + (Array.isArray(value) ? value.length : 0), 0);
  }
  return 0;
}

function normalPreview(converted) {
  const firstSheet = converted.sheets?.[0] || Object.keys(converted.data || {})[0];
  const rows = converted.data?.[firstSheet] || [];
  return truncatePreview({
    sheet: firstSheet,
    rows: rows.slice(0, 12),
  });
}

function workbookPreview(converted) {
  const firstSheet = converted.sheets?.[0];
  if (!firstSheet) return '';

  const rows = firstSheet.rows.slice(0, 6).map((row) => ({
    index: row.index,
    cells: row.cells.map((cell) => ({
      address: cell.address,
      value: cell.value,
      type: cell.type,
      formula: cell.formula,
    })),
  }));

  return truncatePreview({ sheet: firstSheet.name, dimension: firstSheet.dimension, rows });
}

async function validateSource(direction, filePath, originalName, overrides = []) {
  if (direction === 'excel-json' || direction === 'excel-bson') {
    return validateWorkbook(filePath, originalName, overrides);
  }
  if (direction === 'json-excel') {
    return validateJsonInput(filePath);
  }
  return { diagnostics: [], counts: { totalElements: 0, fatal: 0, recoverable: 0, warnings: 0 }, integrityScore: 100, truncated: false };
}

async function runJsonExcelJob(job, request, startedAt, validation) {
  const payloadText = await fs.readFile(job.tempFilePath, 'utf-8');
  const jsonData = JSON.parse(payloadText);
  const outputName = `excel-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.xlsx`;
  const outputPath = path.join(path.resolve(config.tempStoragePath), outputName);

  await advance(job.id, 55, 'Writing Excel workbook');
  const result = await convertJsonToExcel(jsonData, outputPath);

  await advance(job.id, 80, 'Verifying output');
  const verification = await verifyJsonToExcel({ jsonData, outputFilePath: outputPath });
  const stats = await fs.stat(outputPath);

  return {
    summary: {
      direction: request.direction,
      mode: request.mode,
      targetFormat: 'xlsx',
      filename: `${baseName(job.originalFileName)}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      sizeBytes: stats.size,
      durationMs: Date.now() - startedAt,
      sheetCount: result.sheetCount,
      sheets: result.sheets,
      rowCount: countRowsFromJsonData(jsonData),
      cellCount: validation.counts.totalElements,
      verification,
      diagnostics: validation.diagnostics,
      counts: validation.counts,
      integrityScore: validation.integrityScore,
      preview: truncatePreview({ sheets: result.sheets, sheetCount: result.sheetCount }),
    },
    outputPath,
    payload: null,
  };
}

async function runExcelBsonJob(job, request, startedAt, validation) {
  const outputName = `bson-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.bson`;
  const outputPath = path.join(path.resolve(config.tempStoragePath), outputName);

  await advance(job.id, 55, 'Serializing BSON documents');
  const result = await convertExcelToBson(job.tempFilePath, outputPath);

  await advance(job.id, 80, 'Verifying output');
  const verification = await verifyExcelToBson({
    sourceFilePath: job.tempFilePath,
    outputFilePath: outputPath,
  });

  return {
    summary: {
      direction: request.direction,
      mode: request.mode,
      targetFormat: 'bson',
      filename: `${baseName(job.originalFileName)}.bson`,
      mimeType: 'application/bson',
      sizeBytes: result.sizeBytes,
      durationMs: Date.now() - startedAt,
      sheetCount: result.sheetCount,
      sheets: result.sheets,
      rowCount: null,
      cellCount: validation.counts.totalElements,
      verification,
      diagnostics: validation.diagnostics,
      counts: validation.counts,
      integrityScore: validation.integrityScore,
      preview: truncatePreview({ sheets: result.sheets, sheetCount: result.sheetCount }),
    },
    outputPath,
    payload: null,
  };
}

async function runBsonExcelJob(job, request, startedAt, validation) {
  const tempDir = path.resolve(config.tempStoragePath);
  const xlsxPath = path.join(tempDir, `bson-excel-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.xlsx`);
  const exportBase = baseName(job.originalFileName);
  const workbookFileName = `${exportBase}.xlsx`;
  const sidecarFileName = `${exportBase}.metadata.json`;

  await advance(job.id, 55, 'Writing Excel workbook');
  const converted = await convertBsonToExcel(job.tempFilePath, xlsxPath, {
    originalFilename: job.originalFileName,
    workbookFileName,
  });

  await advance(job.id, 70, 'Packaging workbook and metadata');
  const workbookBuffer = await fs.readFile(xlsxPath);
  const sidecarBuffer = Buffer.from(JSON.stringify(converted.sidecar, null, 2), 'utf-8');
  const zipBuffer = buildStoreZip([
    { name: workbookFileName, data: workbookBuffer },
    { name: sidecarFileName, data: sidecarBuffer },
  ]);
  const zipPath = path.join(tempDir, `bson-excel-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.zip`);
  await fs.writeFile(zipPath, zipBuffer);

  await advance(job.id, 80, 'Verifying output');
  const verification = await verifyBsonToExcel({
    sourceFilePath: job.tempFilePath,
    outputFilePath: xlsxPath,
    sidecar: converted.sidecar,
    originalName: workbookFileName,
    expectedConversionId: converted.sidecar.conversionId,
  });

  await purgeTempFile(xlsxPath);
  await purgeTempFile(converted.sidecarPath);

  return {
    summary: {
      direction: request.direction,
      mode: request.mode,
      targetFormat: 'zip',
      filename: `${exportBase}.zip`,
      mimeType: 'application/zip',
      sizeBytes: zipBuffer.length,
      durationMs: Date.now() - startedAt,
      sheetCount: converted.sheetCount,
      sheets: converted.sheets,
      rowCount: converted.rowCount,
      cellCount: validation.counts.totalElements,
      verification,
      diagnostics: validation.diagnostics,
      counts: validation.counts,
      integrityScore: validation.integrityScore,
      preview: truncatePreview({
        sheets: converted.sheets,
        sheetCount: converted.sheetCount,
        files: [workbookFileName, sidecarFileName],
      }),
    },
    outputPath: zipPath,
    payload: null,
  };
}

async function runJsExtractionJob(job, request, startedAt) {
  const result = await extractStaticJsData(job.tempFilePath, false);
  const payload = JSON.stringify(result.data, null, 2);

  return {
    summary: {
      direction: request.direction,
      mode: 'normal',
      targetFormat: 'json',
      filename: `${baseName(job.originalFileName)}.extracted.json`,
      mimeType: 'application/json',
      sizeBytes: Buffer.byteLength(payload, 'utf-8'),
      durationMs: Date.now() - startedAt,
      sheetCount: 0,
      sheets: [],
      rowCount: result.count,
      cellCount: null,
      verification: verifyExtractedJson({ extracted: result }),
      diagnostics: [],
      counts: { totalElements: result.count, fatal: 0, recoverable: 0, warnings: 0 },
      integrityScore: 100,
      preview: truncatePreview(result.data),
    },
    outputPath: null,
    payload,
  };
}

/**
 * Runs a queued conversion job and publishes real progress stages through
 * the job manager (TRD §10.8, §7.15).
 *
 * Idempotent start: terminal jobs and jobs already executing in this process
 * are skipped, so a duplicated queue call cannot produce a second output.
 */
export async function runConversionJob(jobId, { timeoutMs } = {}) {
  const job = jobManager.getJob(jobId);
  if (!job || !job.request) return;
  if (['completed', 'failed', 'cancelled'].includes(job.status)) return;
  if (inFlightJobs.has(jobId)) return;

  inFlightJobs.add(jobId);
  try {
    await executeWithTimeout(jobId, () => executeConversionJob(jobId), timeoutMs);
  } finally {
    inFlightJobs.delete(jobId);
  }
}

async function executeConversionJob(jobId) {
  const job = jobManager.getJob(jobId);
  if (!job || !job.request) return;

  const request = job.request;
  const startedAt = Date.now();

  try {
    await advance(jobId, 8, 'Validating input');
    const validation = await validateSource(
      request.direction,
      job.tempFilePath,
      job.originalFileName,
      request.overrides,
    );

    if (validation.counts.fatal > 0) {
      jobManager.failJob(
        jobId,
        validation.diagnostics.find((item) => item.severity === 'fatal')?.detail
          || 'The source file failed validation.',
        {
          direction: request.direction,
          mode: request.mode,
          targetFormat: request.targetFormat,
          diagnostics: validation.diagnostics,
          counts: validation.counts,
          integrityScore: 0,
          durationMs: Date.now() - startedAt,
        },
      );
      await persistJob(jobManager.getJob(jobId));
      return;
    }

    if (jobHasStopped(jobId)) return;

    await advance(jobId, 25, 'Reading source structure');
    await yieldToEventLoop();
    if (jobHasStopped(jobId)) return;

    let output;

    if (request.direction === 'json-excel') {
      await advance(jobId, 45, 'Mapping rows to worksheets');
      await yieldToEventLoop();
      output = await runJsonExcelJob(job, request, startedAt, validation);
    } else if (request.direction === 'excel-bson') {
      output = await runExcelBsonJob(job, request, startedAt, validation);
    } else if (request.direction === 'bson-excel') {
      output = await runBsonExcelJob(job, request, startedAt, validation);
    } else if (request.direction === 'js-extract') {
      await advance(jobId, 45, 'Extracting static data');
      output = await runJsExtractionJob(job, request, startedAt);
    } else {
      await advance(jobId, 45, 'Extracting cell values');
      await yieldToEventLoop();

      let converted;
      if (request.mode === 'workbook') {
        converted = convertExcelToWorkbookJson(
          job.tempFilePath,
          job.originalFileName,
          request.sheets,
          request.overrides,
        );
      } else {
        converted = convertExcelToNormalJson(
          job.tempFilePath,
          request.sheets,
          request.overrides,
        );
      }

      // Workbook JSON can exceed V8's ~512 MB string cap at large inputs, so it
      // is streamed to a temp file (byte-identical pretty JSON) and delivered as
      // a file, mirroring the BSON/xlsx jobs. Normal JSON stays in memory.
      const streamedPath = request.mode === 'workbook'
        ? path.join(path.resolve(config.tempStoragePath), `excel-json-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`)
        : null;

      let payload = null;
      let sizeBytes;
      if (streamedPath) {
        await advance(jobId, 70, 'Writing JSON output');
        try {
          await writeJsonToFile(converted, streamedPath);
        } catch (error) {
          await purgeTempFile(streamedPath);
          throw error;
        }
        ({ size: sizeBytes } = await fs.stat(streamedPath));
      } else {
        payload = JSON.stringify(converted, null, 2);
        sizeBytes = Buffer.byteLength(payload, 'utf-8');
      }

      const rowCount = request.mode === 'workbook'
        ? converted.sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0)
        : Object.values(converted.data).reduce((sum, rows) => sum + rows.length, 0);

      await advance(jobId, 80, 'Verifying output');
      await yieldToEventLoop();

      const verification = await verifyExcelToJson({
        sourceFilePath: job.tempFilePath,
        mode: request.mode,
        converted,
        selectedSheets: request.sheets,
        overrides: request.overrides,
        originalName: job.originalFileName,
      });

      output = {
        summary: {
          direction: request.direction,
          mode: request.mode,
          targetFormat: 'json',
          filename: `${baseName(job.originalFileName)}-${request.mode}.json`,
          mimeType: 'application/json',
          sizeBytes,
          durationMs: Date.now() - startedAt,
          sheetCount: converted.sheetCount,
          sheets: request.mode === 'workbook'
            ? converted.sheets.map((sheet) => sheet.name)
            : converted.sheets,
          rowCount,
          cellCount: validation.counts.totalElements,
          verification,
          diagnostics: validation.diagnostics,
          counts: validation.counts,
          integrityScore: validation.integrityScore,
          preview: request.mode === 'workbook' ? workbookPreview(converted) : normalPreview(converted),
        },
        outputPath: streamedPath,
        payload,
      };
    }

    if (jobHasStopped(jobId)) {
      if (output.outputPath) await purgeTempFile(output.outputPath);
      return;
    }

    await advance(jobId, 94, 'Finalizing output');
    await yieldToEventLoop();
    if (jobHasStopped(jobId)) {
      if (output.outputPath) await purgeTempFile(output.outputPath);
      return;
    }

    const verification = output.summary.verification;
    if (!verification?.verified) {
      if (output.outputPath) await purgeTempFile(output.outputPath);
      jobManager.failJob(jobId, 'Output verification failed.', {
        ...output.summary,
        diagnostics: [
          ...(output.summary.diagnostics || []),
          {
            severity: 'fatal',
            code: 'ERR_OUTPUT_VERIFICATION',
            detail: verification?.errors?.join(' ') || 'Generated output could not be verified.',
            resolution: 'Retry the conversion or adjust the source data.',
          },
        ],
      });
      await persistJob(jobManager.getJob(jobId));
      return;
    }

    jobManager.completeJob(jobId, {
      ...output.summary,
      payload: output.payload,
      outputPath: output.outputPath,
    });

    const persistableOwner = job.userId != null && job.saved !== false;
    let quotaAllows = false;
    if (persistableOwner) {
      const usage = await userUsage(job.userId);
      quotaAllows = usage.usedBytes + (output.summary.sizeBytes || 0) <= usage.quotaBytes;
    }

    const recorded = await persistJob(jobManager.getJob(jobId));

    // Permanent outputs only exist for saved records that still fit the quota.
    // When the DB is down (dev/tests) the vault itself is the permanent store.
    const persistable =
      persistableOwner && quotaAllows && (Boolean(recorded) || !isDbReady());

    let storedKey = output.outputPath || null;
    if (persistable && remoteStorageEnabled()) {
      const stored = await persistOutputObject({
        ownerId: job.userId,
        jobId,
        filePath: output.outputPath,
        payload: output.payload,
        fileName: output.summary.filename,
        mimeType: output.summary.mimeType,
      });
      if (stored) {
        storedKey = stored.r2Key;
        jobManager.setOutputObjectKey(jobId, stored.r2Key);
        // R2 is now canonical for this output; release the local temp copy.
        if (output.outputPath) await purgeTempFile(output.outputPath);
        await persistJob(jobManager.getJob(jobId));
      }
    }

    if (persistable) {
      const outputBytes = output.summary.sizeBytes || 0;
      fileVault.register({
        filePath: storedKey || `memory:${jobId}`,
        ownerId: job.userId,
        kind: 'output',
        sizeBytes: outputBytes,
        fileName: output.summary.filename || '',
        jobId,
      });

      if (storedKey) {
        await saveFileRecord({
          userId: job.userId,
          conversionId: recorded?._id ?? null,
          role: 'output',
          r2Key: storedKey,
          sizeBytes: outputBytes,
          mimeType: output.summary.mimeType,
        });
      }
    }

    // Registered-user sources stay in the vault until the user deletes them
    // (PRD §7.5), while guest sources are released after conversion (PRD §9.3).
    const flagged = (output.summary.counts?.recoverable || 0) + (output.summary.counts?.warnings || 0) > 0;
    if (job.userId == null && !flagged) {
      await purgeTempFile(job.tempFilePath);
    }
  } catch (error) {
    // A cancel/timeout may have purged the source mid-read; the terminal state
    // is already persisted by whoever stopped the job, so just exit quietly.
    if (jobHasStopped(jobId)) {
      logger.info('Conversion stopped before completion', { jobId, error: error.message });
      return;
    }

    logger.error('Async conversion job crashed', { jobId, error: error.message });
    jobManager.failJob(jobId, error.message, {
      direction: request.direction,
      mode: request.mode,
      targetFormat: request.targetFormat,
      diagnostics: [
        {
          severity: 'fatal',
          code: 'ERR_CONVERSION_CRASHED',
          detail: error.message,
          resolution: 'Verify the file contents and retry the conversion.',
        },
      ],
      counts: { totalElements: 0, fatal: 1, recoverable: 0, warnings: 0 },
      integrityScore: 0,
      durationMs: Date.now() - startedAt,
    });
    await persistJob(jobManager.getJob(jobId));
  }
}