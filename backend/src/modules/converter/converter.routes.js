import express from 'express';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { z } from 'zod';
import { upload } from '../storage/upload.service.js';
import { requireJobOwnership } from '../../core/middleware/authentication.middleware.js';
import { validateUploadedFile } from '../file-processing/file-validation.service.js';
import { purgeTempFile } from '../storage/cleanup.service.js';
import { quarantineFile } from '../storage/quarantine.service.js';
import { convertExcelToNormalJson } from './excelToNormalJson.js';
import { convertExcelToWorkbookJson } from './excelToWorkbookJson.js';
import { convertJsonToExcel } from './jsonToExcel.js';
import { convertExcelToBson } from './excelToBson.js';
import { extractStaticJsData } from './jsStaticExtractor.js';
import { inspectWorkbook } from './workbookInspector.js';
import { runConversionJob } from './conversion.worker.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault } from '../storage/storage.service.js';
import { saveFileRecord } from '../storage/file.repository.js';
import { persistSourceObject } from '../storage/output-storage.service.js';
import { ensureLocalCopy } from '../storage/download.service.js';
import { persistJob } from '../history/history.service.js';
import {
  canPersistOwner,
  findRecordedByIdempotencyKey,
  isDbReady,
} from '../history/conversion.repository.js';
import {
  canTrackCapacity,
  evaluateSaveCapacity,
  capacityPayload,
} from '../history/capacity.service.js';
import {
  parseIdempotencyKey,
  idempotencyScope,
  recallIdempotentJob,
  rememberIdempotentJob,
} from './idempotency.service.js';
import { adminStore } from '../admin/adminStore.js';
import {
  verifyExcelToJson,
  verifyJsonToExcel,
  verifyExcelToBson,
  verifyExtractedJson,
} from '../output-verification/output-verification.service.js';
import { config } from '../../core/config/backend.config.js';
import { logger } from '../../core/logger/logger.service.js';
import { rateLimiters } from '../../core/middleware/rate-limit.middleware.js';
import { recordJobConsent } from '../consents/consent.service.js';

const router = express.Router();

const EXCEL_EXTENSIONS = ['.xlsx', '.xls', '.xlsm'];

const overrideSchema = z.object({
  sheet: z.string().min(1).max(128),
  address: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/i),
  value: z.union([z.string().max(5000), z.number(), z.boolean(), z.null()]),
});

const jobRequestSchema = z.object({
  tempId: z.string().min(1).max(255),
  originalName: z.string().min(1).max(255),
  direction: z.enum(['excel-json', 'json-excel', 'excel-bson', 'bson-excel', 'js-extract']),
  mode: z.enum(['normal', 'workbook']).optional().default('normal'),
  sheets: z.array(z.string().min(1).max(128)).max(200).nullable().optional(),
  overrides: z.array(overrideSchema).max(500).optional().default([]),
  consentAccepted: z.literal(true),
  consentVersion: z.string().min(1).max(20).optional().default('1.0'),
});

const excelToJsonRequestSchema = z.object({
  tempId: z.string().min(1).max(255),
  originalName: z.string().min(1).max(255).optional(),
  mode: z.enum(['normal', 'workbook']).optional().default('normal'),
  sheets: z.array(z.string().min(1).max(128)).max(200).nullable().optional(),
});

const jsonToExcelRequestSchema = z.object({
  tempId: z.string().min(1).max(255).optional(),
  jsonData: z.unknown().optional(),
  outputFilename: z.string().trim().min(1).max(255).optional(),
});

const excelToBsonRequestSchema = z.object({
  tempId: z.string().min(1).max(255),
  outputFilename: z.string().trim().min(1).max(255).optional(),
});

const extractJsRequestSchema = z.object({
  tempId: z.string().min(1).max(255).optional(),
  jsCode: z.string().max(5_000_000).optional(),
});

function invalidBody(res, message = 'The conversion request is invalid.', issues = []) {
  return res.status(400).json({
    error: 'INVALID_REQUEST',
    message,
    details: issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  });
}

function tempFilePath(tempId) {
  return path.join(path.resolve(config.tempStoragePath), path.basename(tempId));
}

/** True only when the temp upload belongs to the requesting session (P6.1). */
function ownsUpload(req, tempId) {
  return (req.session?.uploads || []).includes(tempFilePath(tempId));
}

function uploadForbidden(res) {
  return res.status(403).json({
    error: 'UPLOAD_FORBIDDEN',
    message: 'This upload does not belong to your session.',
  });
}

function targetFormatFor(direction) {
  if (direction === 'json-excel') return 'xlsx';
  if (direction === 'excel-bson') return 'bson';
  if (direction === 'bson-excel') return 'zip';
  return 'json';
}

function sourceMimeType(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  return {
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12',
    '.xls': 'application/vnd.ms-excel',
    '.json': 'application/json',
    '.js': 'text/javascript',
    '.bson': 'application/bson',
  }[ext] || 'application/octet-stream';
}

/**
 * Uploads a saved job's source to R2 and registers its canonical storage key.
 * Guests (no account) never get a permanent original, so they keep the local path.
 */
async function registerOriginalSource({ jobId, userId, filePath, fileName, sizeBytes }) {
  if (userId == null) return filePath;

  const object = await persistSourceObject({
    ownerId: userId,
    jobId,
    filePath,
    fileName,
    mimeType: sourceMimeType(fileName),
  });
  const originalKey = object?.r2Key || filePath;

  jobManager.setOriginalObjectKey(jobId, object?.r2Key || null);
  fileVault.register({
    filePath: originalKey,
    ownerId: userId,
    kind: 'original',
    sizeBytes,
    fileName,
    jobId,
  });

  return originalKey;
}

function directionMatchesExtension(direction, extension) {
  if (direction === 'excel-json' || direction === 'excel-bson') {
    return EXCEL_EXTENSIONS.includes(extension);
  }
  if (direction === 'json-excel') return extension === '.json';
  if (direction === 'bson-excel') return extension === '.bson';
  if (direction === 'js-extract') return extension === '.js';
  return false;
}

async function fileIsReadable(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function sendIdempotentReplay(res, jobId) {
  return res.status(202).json({
    success: true,
    accepted: true,
    jobId,
    statusUrl: `/api/jobs/status/${jobId}`,
    idempotentReplay: true,
  });
}

function queueConversion(jobId) {
  setImmediate(() => {
    runConversionJob(jobId).catch((error) => {
      logger.error('Failed to start conversion job', { jobId, error: error.message });
      jobManager.failJob(jobId, 'The conversion worker could not start.');
      persistJob(jobManager.getJob(jobId)).catch(() => {});
    });
  });
}

/**
 * POST /api/converter/upload
 */
router.post('/upload', rateLimiters.upload, (req, res, next) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'FILE_TOO_LARGE',
          message: 'The uploaded file exceeds the strict 50 MB maximum file size limit.',
        });
      }
      if (String(err.message).startsWith('UNSUPPORTED_FORMAT')) {
        return res.status(415).json({
          error: 'UNSUPPORTED_MEDIA_TYPE',
          message: err.message.replace(/^UNSUPPORTED_FORMAT:\s*/, ''),
        });
      }
      return res.status(400).json({ error: 'UPLOAD_ERROR', message: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'NO_FILE_UPLOADED', message: 'Please provide a file to upload.' });
    }

    // Admin-configurable per-file cap, never above the hard 50 MB limit (PRD §3.4).
    const maxBytes = adminStore.getSettings().maxFileSizeMb * 1024 * 1024;
    if (req.file.size > maxBytes) {
      await purgeTempFile(req.file.path);
      return res.status(413).json({
        error: 'FILE_TOO_LARGE',
        message: `The uploaded file exceeds the current ${adminStore.getSettings().maxFileSizeMb} MB maximum file size limit.`,
      });
    }

    const ext = path.extname(req.file.originalname);
    const validation = await validateUploadedFile(req.file.path, req.file.originalname);
    if (!validation.isValid) {
      if (validation.quarantine) {
        let quarantined = null;
        try {
          quarantined = await quarantineFile({
            filePath: req.file.path,
            originalName: req.file.originalname,
            reason: validation.reason,
            signals: validation.signals || [],
            ownerId: req.userId ?? null,
            sessionId: req.sessionID ?? null,
          });
        } catch (quarantineError) {
          logger.error('Quarantine move failed', { error: quarantineError.message });
          await purgeTempFile(req.file.path);
        }

        adminStore.recordSecurityEvent({
          eventType: 'MALICIOUS_FILE_BLOCKED',
          actor: req.session?.user?.email || 'Guest',
          actorEmail: req.session?.user?.email || null,
          sourceIp: req.ip || 'unknown',
          outcome: 'Blocked & Quarantined',
          metadata: {
            originalName: req.file.originalname,
            sizeBytes: req.file.size,
            signalIds: (validation.signals || []).map((signal) => signal.id),
            reason: validation.reason,
            quarantined: Boolean(quarantined),
          },
        });

        return res.status(422).json({
          error: 'MALICIOUS_FILE_QUARANTINED',
          message: 'The uploaded file was flagged by the security scanner and has been quarantined.',
        });
      }

      await purgeTempFile(req.file.path);
      return res.status(validation.status).json({
        error: validation.code,
        message: `File verification failed: ${validation.reason}`,
      });
    }

    if (req.session) {
      const uploads = (req.session.uploads || []).filter((entry) => entry !== req.file.path).slice(-19);
      uploads.push(req.file.path);
      req.session.uploads = uploads;
    }

    res.status(200).json({
      success: true,
      file: {
        tempId: path.basename(req.file.path),
        originalName: req.file.originalname,
        sizeBytes: req.file.size,
        extension: ext.toLowerCase(),
        detectedFormat: validation.detected,
      },
    });
  });
});

/**
 * POST /api/converter/discard
 * Purges a session-uploaded source file when the client switches to local
 * browser processing or removes the file before conversion (PRD §9.3).
 */
router.post('/discard', async (req, res) => {
  const parsed = z.object({ tempId: z.string().min(1).max(255) }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'MISSING_PARAM', message: 'tempId is required' });
  }

  const target = tempFilePath(parsed.data.tempId);
  const uploads = req.session?.uploads || [];

  if (!uploads.includes(target)) {
    return uploadForbidden(res);
  }
  if (jobManager.hasActiveJobForSource(target)) {
    return res.status(409).json({ error: 'UPLOAD_IN_USE', message: 'The file is being converted and cannot be discarded.' });
  }

  await purgeTempFile(target);
  req.session.uploads = uploads.filter((entry) => entry !== target);
  return res.status(200).json({ success: true });
});

/**
 * POST /api/converter/inspect
 * Returns worksheet metadata and a small preview for the converter's
 * pre-conversion review and sheet selector (PRD §6.9.3).
 */
router.post('/inspect', rateLimiters.conversion, async (req, res) => {
  const parsed = z.object({
    tempId: z.string().min(1).max(255),
    originalName: z.string().min(1).max(255).optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'MISSING_PARAM', message: 'tempId is required' });
  }

  const filePath = tempFilePath(parsed.data.tempId);
  if (!(await fileIsReadable(filePath))) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
  }
  if (!ownsUpload(req, parsed.data.tempId)) {
    return uploadForbidden(res);
  }

  if (!EXCEL_EXTENSIONS.includes(path.extname(filePath).toLowerCase())) {
    return res.status(422).json({
      error: 'UNSUPPORTED_FORMAT',
      message: 'Sheet inspection is only available for Excel workbooks.',
    });
  }

  try {
    const inspected = inspectWorkbook(
      filePath,
      parsed.data.originalName || path.basename(parsed.data.tempId),
    );
    return res.status(200).json({ success: true, ...inspected });
  } catch (error) {
    logger.error('Workbook inspection failed', { error: error.message });
    return res.status(422).json({
      error: 'INSPECTION_FAILED',
      message: `The workbook could not be inspected: ${error.message}`,
    });
  }
});

/**
 * POST /api/converter/jobs
 * Queues an asynchronous conversion and returns 202 with the job id (TRD §10.8).
 * Consent is mandatory before the first conversion (PRD §9.1).
 */
router.post('/jobs', rateLimiters.conversion, async (req, res) => {
  const parsed = jobRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_REQUEST',
      message: 'The conversion request is invalid.',
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }

  const request = parsed.data;

  // Consent is mandatory before conversion (PRD §9.1): the request must carry
  // the current policy version and the acceptance is persisted once.
  const consentGate = await recordJobConsent(req, request.consentVersion);
  if (!consentGate.ok) {
    return res.status(409).json({
      error: 'CONSENT_REQUIRED',
      message: 'Review and accept the current Privacy Policy and Terms of Use before converting.',
      currentVersion: consentGate.currentVersion,
    });
  }

  const { key: idempotencyKey, valid: idempotencyKeyValid } = parseIdempotencyKey(req);
  if (!idempotencyKeyValid) {
    return res.status(400).json({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key must be 8-128 characters using letters, digits, dot, underscore, colon or hyphen.',
    });
  }

  const idempotencyOwner = idempotencyScope(req);

  if (idempotencyKey) {
    const replayedJobId = recallIdempotentJob(idempotencyOwner, idempotencyKey);
    if (replayedJobId) return sendIdempotentReplay(res, replayedJobId);

    // Registered users also get a durable check so a retry after a cold start
    // still resolves to the original job.
    if (canPersistOwner(req.userId) && isDbReady()) {
      const recorded = await findRecordedByIdempotencyKey(req.userId, idempotencyKey);
      if (recorded?.jobId) {
        rememberIdempotentJob(idempotencyOwner, idempotencyKey, recorded.jobId);
        return sendIdempotentReplay(res, recorded.jobId);
      }
    }
  }

  const extension = path.extname(request.originalName).toLowerCase();

  if (!directionMatchesExtension(request.direction, extension)) {
    return res.status(422).json({
      error: 'UNSUPPORTED_CONVERSION',
      message: `Direction ${request.direction} is not available for ${extension || 'this file'}.`,
    });
  }

  const sourcePath = tempFilePath(request.tempId);
  if (!(await fileIsReadable(sourcePath))) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
  }
  if (!ownsUpload(req, request.tempId)) {
    return uploadForbidden(res);
  }

  const consent = {
    version: consentGate.consent.consentVersion,
    acceptedAt: consentGate.consent.acceptedAt,
    userId: req.userId ?? null,
  };

  const jobId = crypto.randomUUID();
  const sourceSize = (await fs.stat(sourcePath)).size;

  // Capacity is checked once, before anything becomes permanent (TRD §9.7).
  const capacity = canTrackCapacity(req.userId)
    ? await evaluateSaveCapacity(req.userId, sourceSize)
    : null;
  const saved = !capacity || capacity.saved;

  jobManager.createJob(jobId, {
    originalFileName: request.originalName,
    sourceFormat: extension.replace('.', ''),
    targetFormat: targetFormatFor(request.direction),
    fileSizeBytes: sourceSize,
    tempFilePath: sourcePath,
    userId: req.userId ?? null,
    sessionId: req.sessionID || null,
    saved,
    request: {
      direction: request.direction,
      mode: request.direction === 'excel-json' ? request.mode : 'normal',
      targetFormat: targetFormatFor(request.direction),
      sheets: request.sheets ?? null,
      overrides: request.overrides,
      consent,
      idempotencyKey: idempotencyKey || null,
    },
  });

  if (saved) {
    const originalKey = await registerOriginalSource({
      jobId,
      userId: req.userId,
      filePath: sourcePath,
      fileName: request.originalName,
      sizeBytes: sourceSize,
    });

    const recorded = await persistJob(jobManager.getJob(jobId));
    await saveFileRecord({
      userId: req.userId,
      conversionId: recorded?._id,
      role: 'original',
      r2Key: originalKey,
      sizeBytes: sourceSize,
      mimeType: sourceMimeType(request.originalName),
    });
  }

  // Concurrent duplicates: the unique {userId, idempotencyKey} index lets only
  // one record win. If another request won, replay it instead of running twice.
  if (saved && idempotencyKey && canPersistOwner(req.userId) && isDbReady()) {
    const raced = await findRecordedByIdempotencyKey(req.userId, idempotencyKey);
    if (raced?.jobId && raced.jobId !== jobId) {
      jobManager.removeJob(jobId);
      rememberIdempotentJob(idempotencyOwner, idempotencyKey, raced.jobId);
      return sendIdempotentReplay(res, raced.jobId);
    }
  }
  if (idempotencyKey) rememberIdempotentJob(idempotencyOwner, idempotencyKey, jobId);

  queueConversion(jobId);

  return res.status(202).json({
    success: true,
    accepted: true,
    jobId,
    statusUrl: `/api/jobs/status/${jobId}`,
    ...(capacity ? { capacity: capacityPayload(capacity) } : {}),
  });
});

/**
 * POST /api/converter/jobs/:jobId/retry
 * Re-runs a failed conversion with corrected cells, reusing the retained
 * source file (PRD §10.3, §6.9.4).
 */
router.post('/jobs/:jobId/retry', rateLimiters.conversion, requireJobOwnership, async (req, res) => {
  const params = z.object({ jobId: z.string().trim().min(1).max(200) }).safeParse(req.params);
  if (!params.success) {
    return res.status(400).json({ error: 'MISSING_JOB_ID', message: 'jobId is required.' });
  }

  const retrySchema = z.object({
    overrides: z.array(overrideSchema).max(500).optional().default([]),
  });
  const parsed = retrySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_OVERRIDES', message: 'Cell corrections are invalid.' });
  }

  const original = jobManager.getJob(req.params.jobId);
  if (!original) {
    return res.status(404).json({ error: 'JOB_NOT_FOUND', message: 'The original job no longer exists.' });
  }
  if (!['failed', 'completed'].includes(original.status)) {
    return res.status(409).json({
      error: 'JOB_NOT_RETRYABLE',
      message: 'Only failed or completed jobs can be retried.',
    });
  }

  // A double-clicked retry must resolve to the already queued attempt.
  const activeRetry = jobManager
    .listAllJobs()
    .find((entry) => entry.request?.retryOf === original.id
      && ['pending', 'processing'].includes(entry.status));
  if (activeRetry) {
    return res.status(202).json({
      success: true,
      jobId: activeRetry.id,
      retryOf: original.id,
      idempotentReplay: true,
    });
  }

  // Prefer the local temp copy; fall back to the stored R2 original when the
  // temp file was already swept (P2.4 cleanup).
  let sourcePath = original.tempFilePath;
  if (!sourcePath || !(await fileIsReadable(sourcePath))) {
    if (original.r2OriginalKey) {
      const restoredPath = path.join(
        path.resolve(config.tempStoragePath),
        path.basename(original.tempFilePath || `${original.id}.source`),
      );
      if (await ensureLocalCopy(original.r2OriginalKey, restoredPath)) {
        sourcePath = restoredPath;
      }
    }
  }
  if (!sourcePath || !(await fileIsReadable(sourcePath))) {
    return res.status(410).json({
      error: 'SOURCE_EXPIRED',
      message: 'The temporary source file has expired. Upload the file again to retry.',
    });
  }

  const merged = new Map();
  for (const override of [...(original.request?.overrides || []), ...parsed.data.overrides]) {
    merged.set(`${override.sheet}!${override.address.toUpperCase()}`, {
      sheet: override.sheet,
      address: override.address.toUpperCase(),
      value: override.value,
    });
  }
  const overrides = [...merged.values()];

  const jobId = crypto.randomUUID();
  const capacity = canTrackCapacity(original.userId)
    ? await evaluateSaveCapacity(original.userId, original.fileSizeBytes || 0)
    : null;
  const saved = !capacity || capacity.saved;

  jobManager.createJob(jobId, {
    originalFileName: original.originalFileName,
    sourceFormat: original.sourceFormat,
    targetFormat: original.targetFormat,
    fileSizeBytes: original.fileSizeBytes,
    tempFilePath: sourcePath,
    userId: original.userId ?? null,
    sessionId: original.sessionId || req.sessionID || null,
    saved,
    request: {
      ...original.request,
      overrides,
      retryOf: original.id,
      // Never inherit the original request's key: it is already claimed.
      idempotencyKey: null,
    },
  });

  if (saved) {
    const originalKey = await registerOriginalSource({
      jobId,
      userId: original.userId,
      filePath: sourcePath,
      fileName: original.originalFileName,
      sizeBytes: original.fileSizeBytes || 0,
    });

    const recorded = await persistJob(jobManager.getJob(jobId));
    await saveFileRecord({
      userId: original.userId,
      conversionId: recorded?._id,
      role: 'original',
      r2Key: originalKey,
      sizeBytes: original.fileSizeBytes || 0,
      mimeType: sourceMimeType(original.originalFileName),
    });
  }
  queueConversion(jobId);
  return res.status(202).json({
    success: true,
    jobId,
    retryOf: original.id,
    ...(capacity ? { capacity: capacityPayload(capacity) } : {}),
  });
});

/**
 * POST /api/converter/excel-to-json
 */
router.post('/excel-to-json', rateLimiters.conversion, async (req, res) => {
  const parsed = excelToJsonRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    if (req.body?.tempId === undefined) {
      return res.status(400).json({ error: 'MISSING_PARAM', message: 'tempId is required' });
    }
    return invalidBody(res, 'The Excel to JSON request is invalid.', parsed.error.issues);
  }

  const { tempId, originalName, mode, sheets } = parsed.data;
  const filePath = tempFilePath(tempId);

  if (!ownsUpload(req, tempId)) {
    return uploadForbidden(res);
  }
  if (!(await fileIsReadable(filePath))) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
  }

  try {
    const startTime = Date.now();
    let convertedOutput = null;

    if (mode === 'workbook') {
      convertedOutput = convertExcelToWorkbookJson(filePath, originalName || 'workbook.xlsx', sheets);
    } else {
      convertedOutput = convertExcelToNormalJson(filePath, sheets);
    }

    const durationMs = Date.now() - startTime;

    // Output Verification compares the produced JSON against the source cells.
    const verification = await verifyExcelToJson({
      sourceFilePath: filePath,
      mode,
      converted: convertedOutput,
      selectedSheets: sheets,
      originalName: originalName || 'workbook.xlsx',
    });

    logger.info('Excel to JSON conversion & verification successful', { mode, durationMs });

    res.status(200).json({
      success: true,
      conversionMode: mode,
      processingDurationMs: durationMs,
      verificationReport: verification,
      result: convertedOutput,
    });
  } catch (error) {
    logger.error('Excel to JSON conversion error', { error: error.message });
    res.status(500).json({ error: 'CONVERSION_FAILED', message: error.message });
  }
});

/**
 * POST /api/converter/json-to-excel
 */
router.post('/json-to-excel', rateLimiters.conversion, async (req, res) => {
  const parsed = jsonToExcelRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return invalidBody(res, 'The JSON to Excel request is invalid.', parsed.error.issues);
  }

  const { tempId, jsonData, outputFilename = 'converted.xlsx' } = parsed.data;

  try {
    let dataToConvert = jsonData;
    if (tempId) {
      if (!ownsUpload(req, tempId)) {
        return uploadForbidden(res);
      }
      const inputPath = tempFilePath(tempId);
      if (!(await fileIsReadable(inputPath))) {
        return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
      }
      const rawContent = await fs.readFile(inputPath, 'utf-8');
      dataToConvert = JSON.parse(rawContent);
    }

    if (!dataToConvert) {
      return res.status(400).json({ error: 'MISSING_DATA', message: 'Data or tempId required.' });
    }

    const uniqueName = `excel-${Date.now()}-${Math.round(Math.random() * 1e9)}.xlsx`;
    const outputPath = path.join(path.resolve(config.tempStoragePath), uniqueName);

    const startTime = Date.now();
    const result = await convertJsonToExcel(dataToConvert, outputPath);

    // Verify generated Excel output against the JSON input model
    const verification = await verifyJsonToExcel({
      jsonData: dataToConvert,
      outputFilePath: outputPath,
    });

    const durationMs = Date.now() - startTime;

    res.status(200).json({
      success: true,
      outputFile: {
        tempId: uniqueName,
        suggestedName: outputFilename.endsWith('.xlsx') ? outputFilename : `${outputFilename}.xlsx`,
        sheetCount: result.sheetCount,
        sheets: result.sheets,
      },
      verificationReport: verification,
      processingDurationMs: durationMs,
    });
  } catch (error) {
    logger.error('JSON to Excel error', { error: error.message });
    res.status(500).json({ error: 'CONVERSION_FAILED', message: error.message });
  }
});

/**
 * POST /api/converter/excel-to-bson
 */
router.post('/excel-to-bson', rateLimiters.conversion, async (req, res) => {
  const parsed = excelToBsonRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    if (req.body?.tempId === undefined) {
      return res.status(400).json({ error: 'MISSING_PARAM', message: 'tempId is required' });
    }
    return invalidBody(res, 'The Excel to BSON request is invalid.', parsed.error.issues);
  }

  const { tempId, outputFilename = 'converted.bson' } = parsed.data;
  const filePath = tempFilePath(tempId);
  const uniqueName = `bson-${Date.now()}-${Math.round(Math.random() * 1e9)}.bson`;
  const outputPath = path.join(path.resolve(config.tempStoragePath), uniqueName);

  if (!ownsUpload(req, tempId)) {
    return uploadForbidden(res);
  }
  if (!(await fileIsReadable(filePath))) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
  }

  try {
    const startTime = Date.now();
    const result = await convertExcelToBson(filePath, outputPath);

    // Verify generated BSON output against the source worksheet
    const verification = await verifyExcelToBson({
      sourceFilePath: filePath,
      outputFilePath: outputPath,
    });

    const durationMs = Date.now() - startTime;

    res.status(200).json({
      success: true,
      outputFile: {
        tempId: uniqueName,
        suggestedName: outputFilename.endsWith('.bson') ? outputFilename : `${outputFilename}.bson`,
        sizeBytes: result.sizeBytes,
        sheetCount: result.sheetCount,
        sheets: result.sheets,
      },
      verificationReport: verification,
      processingDurationMs: durationMs,
    });
  } catch (error) {
    logger.error('Excel to BSON error', { error: error.message });
    res.status(500).json({ error: 'CONVERSION_FAILED', message: error.message });
  }
});

/**
 * POST /api/converter/extract-js-data
 */
router.post('/extract-js-data', rateLimiters.conversion, async (req, res) => {
  const parsed = extractJsRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return invalidBody(res, 'The JavaScript extraction request is invalid.', parsed.error.issues);
  }

  const { tempId, jsCode } = parsed.data;
  try {
    let sourceInput = jsCode;
    let isRaw = true;
    if (tempId) {
      if (!ownsUpload(req, tempId)) {
        return uploadForbidden(res);
      }
      sourceInput = tempFilePath(tempId);
      if (!(await fileIsReadable(sourceInput))) {
        return res.status(404).json({ error: 'FILE_NOT_FOUND', message: 'Uploaded file could not be found.' });
      }
      isRaw = false;
    }

    const startTime = Date.now();
    const result = await extractStaticJsData(sourceInput, isRaw);
    const durationMs = Date.now() - startTime;

    res.status(200).json({
      success: true,
      extractedData: result.data,
      count: result.count,
      type: result.type,
      verificationReport: verifyExtractedJson({ extracted: result }),
      processingDurationMs: durationMs,
    });
  } catch (error) {
    res.status(422).json({ error: 'EXTRACTION_FAILED', message: error.message });
  }
});

export default router;
