import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { requireAuth } from '../../core/middleware/authorization.middleware.js';
import {
  denyAdminFileContent,
  identifyUser,
  requireJobOwnership,
} from '../../core/middleware/authentication.middleware.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault } from '../storage/storage.service.js';
import { purgeTempFile } from '../storage/cleanup.service.js';
import { deleteStoredKeyControlled } from '../storage/deletion.service.js';
import {
  sendStoredObject,
  storedKeyExists,
} from '../storage/download.service.js';
import {
  deleteInactiveRecorded,
  deleteRecordedByJobId,
  markOriginalDeleted,
  markOutputDeleted,
  markRecordedCancelled,
} from '../history/conversion.repository.js';
import {
  HISTORY_DIRECTIONS,
  HISTORY_STATUSES,
  loadHistory,
  persistJob,
} from '../history/history.service.js';

const router = express.Router();

const ACTIVE_STATUSES = ['pending', 'processing'];

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(25),
  status: z.enum([...HISTORY_STATUSES]).optional().default('all'),
  direction: z.enum([...HISTORY_DIRECTIONS]).optional().default('all'),
  search: z.string().trim().max(120).optional().default(''),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
});

const jobIdSchema = z.object({ jobId: z.string().trim().min(1).max(200) });

function validateJobId(req, res, next) {
  if (!jobIdSchema.safeParse(req.params).success) {
    return res.status(400).json({ error: 'MISSING_JOB_ID', message: 'jobId is required.' });
  }
  next();
}

function publicResult(result) {
  if (!result) return null;
  const { payload, outputPath, ...visible } = result;
  return visible;
}

function originalAvailable(job) {
  if (job.originalDeletedAt) return false;
  if (job.r2OriginalKey) return true;
  return Boolean(job.tempFilePath && fileVault.has(job.tempFilePath));
}

function outputAvailable(job) {
  if (job.outputDeletedAt || !job.result) return false;
  if (job.r2ConvertedKey) return true;
  if (job.result.outputPath) return fileVault.has(job.result.outputPath) || fs.existsSync(job.result.outputPath);
  return job.result.payload != null;
}

function recordedAvailability(doc) {
  return {
    originalAvailable: !doc.originalDeletedAt && storedKeyExists(doc.r2OriginalKey),
    outputAvailable: !doc.outputDeletedAt && storedKeyExists(doc.r2ConvertedKey),
  };
}

/** 202 response that reports the true state: bytes still present, retry queued. */
function pendingDeletionResponse(res, kind) {
  return res.status(202).json({
    success: true,
    deletionStatus: 'pending',
    ...(kind === 'original' ? { originalAvailable: true } : { outputAvailable: true }),
    message: 'Storage deletion is pending and will be retried automatically. The file is still stored.',
  });
}

/**
 * Status payload rebuilt from the stored conversion after a restart, when the
 * in-memory job (and any JSON payload held in it) is gone.
 */
function recordedStatusPayload(doc) {
  const summary = doc.summary || {};
  const verification = doc.verificationReport || {};
  const availability = recordedAvailability(doc);

  return {
    id: doc.jobId,
    status: doc.status,
    progress: typeof doc.progress === 'number' ? doc.progress : (doc.status === 'completed' ? 100 : 0),
    stage: doc.stage || (
      doc.status === 'completed'
        ? 'Completed'
        : doc.status === 'failed'
          ? 'Failed'
          : doc.status === 'cancelled'
            ? 'Cancelled by user'
            : 'Queued'
    ),
    result: summary.outputFileName
      ? {
          direction: doc.direction,
          mode: doc.conversionMode,
          targetFormat: doc.targetFormat,
          filename: summary.outputFileName,
          sizeBytes: summary.outputSizeBytes || 0,
          durationMs: doc.processingDurationMs || 0,
          sheetCount: summary.sheetCount ?? null,
          rowCount: summary.rowCount ?? null,
          cellCount: summary.cellCount ?? null,
          integrityScore: summary.integrityScore ?? null,
          counts: summary.counts || { fatal: 0, recoverable: 0, warnings: 0 },
          verification: {
            verified: Boolean(verification.verified),
            coveragePct: verification.supportedCoveragePct ?? 0,
          },
          diagnostics: [],
        }
      : null,
    error: doc.errorMessage || null,
    file: {
      name: doc.originalFileName,
      sizeBytes: doc.fileSizeBytes,
      sourceFormat: doc.sourceFormat,
      targetFormat: doc.targetFormat,
    },
    originalAvailable: availability.originalAvailable,
    outputAvailable: availability.outputAvailable,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

/**
 * GET /api/jobs
 * Lists the authenticated user's own conversion history, newest first
 * (PRD §7.3). Backed by the `conversions` collection when the database is
 * available, with in-memory jobs overlaid; supports pagination, status and
 * direction filters, filename search, and created-at sorting.
 */
router.get('/', identifyUser, requireAuth, async (req, res) => {
  const parsed = historyQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'INVALID_QUERY',
      message: 'The history query parameters are invalid.',
      details: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  const { data, stats, pagination } = await loadHistory(req.userId, parsed.data);
  res.status(200).json({ success: true, data, stats, pagination });
});

/**
 * GET /api/jobs/status/:jobId
 * Returns current progress, processing stage, and converted results when complete
 * (TRD §7.15). Guests may poll transient jobs from their own session; ownership
 * is enforced server-side, including for stored conversions after a restart.
 */
router.get('/status/:jobId', identifyUser, validateJobId, requireJobOwnership, (req, res) => {
  const { jobId } = req.params;
  const job = req.job || jobManager.getJob(jobId);

  if (!job) {
    return res.status(200).json({
      success: true,
      job: recordedStatusPayload(req.recordedConversion),
    });
  }

  res.status(200).json({
    success: true,
    job: {
      id: job.id,
      status: job.status,
      progress: job.progress,
      stage: job.stage,
      result: publicResult(job.result),
      error: job.error,
      file: {
        name: job.originalFileName,
        sizeBytes: job.fileSizeBytes,
        sourceFormat: job.sourceFormat,
        targetFormat: job.targetFormat,
      },
      originalAvailable: originalAvailable(job),
      outputAvailable: outputAvailable(job),
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    },
  });
});

/**
 * GET /api/jobs/download/:jobId
 * Streams the converted output only to the job owner (PRD §9.2, TRD §10.13).
 */
router.get('/download/:jobId', denyAdminFileContent, identifyUser, validateJobId, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    const availability = recordedAvailability(recorded);
    const outputName = recorded.summary?.outputFileName;

    if (
      recorded.status !== 'completed' ||
      !availability.outputAvailable ||
      !outputName
    ) {
      return res.status(409).json({
        error: 'OUTPUT_NOT_READY',
        message: 'The converted output is no longer available. Convert the file again to download it.',
      });
    }

    return sendStoredObject(res, recorded.r2ConvertedKey, path.basename(outputName));
  }

  if (job.status !== 'completed' || !job.result || job.outputDeletedAt) {
    return res.status(409).json({
      error: 'OUTPUT_NOT_READY',
      message: 'The converted output is not available for this job.',
    });
  }

  const { payload, outputPath, filename, mimeType } = job.result;
  const safeName = path.basename(filename || 'converted-output');

  if (job.r2ConvertedKey) {
    const handled = await sendStoredObject(
      res,
      job.r2ConvertedKey,
      safeName,
      mimeType || null,
    );
    await jobManager.consumeOutput(job.id);
    return handled;
  }

  if (outputPath) {
    if (!fileVault.has(outputPath) && !fs.existsSync(outputPath)) {
      return res.status(410).json({
        error: 'OUTPUT_DELETED',
        message: 'The converted output has been deleted from storage.',
      });
    }
    return res.download(outputPath, safeName, async (error) => {
      if (error && !res.headersSent) {
        res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the converted file.' });
      }
      await jobManager.consumeOutput(job.id);
    });
  }

  if (typeof payload === 'string') {
    res.setHeader('Content-Type', mimeType || 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.on('finish', () => {
      jobManager.consumeOutput(job.id).catch(() => {});
    });
    return res.send(payload);
  }

  return res.status(404).json({ error: 'OUTPUT_NOT_FOUND', message: 'The converted output has already been consumed.' });
});

/**
 * GET /api/jobs/original/:jobId
 * Streams the stored original upload back to its owner (PRD §7.4).
 */
router.get('/original/:jobId', denyAdminFileContent, identifyUser, validateJobId, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    const availability = recordedAvailability(recorded);

    if (!availability.originalAvailable) {
      return res.status(410).json({
        error: 'ORIGINAL_DELETED',
        message: 'The original file has been deleted from storage.',
      });
    }

    return sendStoredObject(
      res,
      recorded.r2OriginalKey,
      path.basename(recorded.originalFileName),
    );
  }

  if (job.r2OriginalKey) {
    return sendStoredObject(
      res,
      job.r2OriginalKey,
      path.basename(job.originalFileName),
    );
  }

  if (!job.tempFilePath) {
    return res.status(404).json({ error: 'ORIGINAL_NOT_FOUND', message: 'The original file is not stored for this entry.' });
  }
  if (job.originalDeletedAt || !fileVault.has(job.tempFilePath) || !fs.existsSync(job.tempFilePath)) {
    return res.status(410).json({
      error: 'ORIGINAL_DELETED',
      message: 'The original file has been deleted from storage.',
    });
  }

  return res.download(job.tempFilePath, path.basename(job.originalFileName), (error) => {
    if (error && !res.headersSent) {
      res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the original file.' });
    }
  });
});

/**
 * POST /api/jobs/cancel/:jobId
 * Cancels a queued or running job and purges its buffers (PRD §2.3, TRD §10.9).
 */
router.post('/cancel/:jobId', identifyUser, validateJobId, requireJobOwnership, async (req, res) => {
  const { jobId } = req.params;

  // Atomic transition: whoever wins the race gets the job, everyone else gets
  // a 409. A job that already completed/failed is never rewritten.
  const cancelledJob = await jobManager.cancelJob(jobId);
  if (cancelledJob) {
    await persistJob(cancelledJob);
    return res.status(200).json({
      success: true,
      message: 'Conversion job has been cancelled and temporary storage purged.',
      job: {
        id: cancelledJob.id,
        status: cancelledJob.status,
      },
    });
  }

  // No live job (another serverless instance, or memory lost): cancel the
  // stored record if it is still active.
  const recorded = await markRecordedCancelled(jobId, req.userId);
  if (recorded) {
    return res.status(200).json({
      success: true,
      message: 'Conversion job has been cancelled.',
      job: {
        id: recorded.jobId,
        status: 'cancelled',
      },
    });
  }

  const current = jobManager.getJob(jobId) || req.recordedConversion;
  return res.status(409).json({
    error: 'JOB_NOT_CANCELLABLE',
    message: 'Only queued or in-progress jobs can be cancelled.',
    status: current?.status || null,
  });
});

/**
 * DELETE /api/jobs/:jobId/original
 * Permanently deletes only the stored original file (PRD §7.4).
 */
router.delete('/:jobId/original', identifyUser, requireAuth, validateJobId, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    if (!recorded.originalDeletedAt && storedKeyExists(recorded.r2OriginalKey)) {
      const deletion = await deleteStoredKeyControlled(recorded.r2OriginalKey);
      if (deletion.status === 'pending') return pendingDeletionResponse(res, 'original');
    }
    await markOriginalDeleted(recorded.jobId);
    return res.status(200).json({ success: true, deletionStatus: 'deleted', originalAvailable: false });
  }

  if (job.r2OriginalKey || job.tempFilePath) {
    const canonicalKey = job.r2OriginalKey || job.tempFilePath;
    const deletion = await deleteStoredKeyControlled(canonicalKey);
    if (deletion.status === 'pending') return pendingDeletionResponse(res, 'original');

    fileVault.forget(canonicalKey);

    // Remote mode keeps a local temp copy for retries; drop it after the
    // canonical object is gone so the same bytes are not left on disk.
    if (job.r2OriginalKey && job.tempFilePath) {
      await purgeTempFile(job.tempFilePath);
    }

    jobManager.markSourceDeleted(job.tempFilePath);
    await markOriginalDeleted(job.id);
  }

  res.status(200).json({ success: true, deletionStatus: 'deleted', originalAvailable: false });
});

/**
 * DELETE /api/jobs/:jobId/output
 * Permanently deletes only the converted output (PRD §7.4).
 */
router.delete('/:jobId/output', identifyUser, requireAuth, validateJobId, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    const availability = recordedAvailability(recorded);
    if (!recorded.outputDeletedAt && !availability.outputAvailable) {
      return res.status(409).json({
        error: 'OUTPUT_UNAVAILABLE',
        message: 'There is no stored converted output for this entry.',
      });
    }
    if (!recorded.outputDeletedAt && storedKeyExists(recorded.r2ConvertedKey)) {
      const deletion = await deleteStoredKeyControlled(recorded.r2ConvertedKey);
      if (deletion.status === 'pending') return pendingDeletionResponse(res, 'output');
    }
    await markOutputDeleted(recorded.jobId);
    return res.status(200).json({ success: true, deletionStatus: 'deleted', outputAvailable: false });
  }

  if (!outputAvailable(job)) {
    return res.status(409).json({
      error: 'OUTPUT_UNAVAILABLE',
      message: 'There is no stored converted output for this entry.',
    });
  }

  const canonicalKey = job.r2ConvertedKey || job.result?.outputPath || `memory:${job.id}`;

  if (canonicalKey.startsWith('memory:')) {
    fileVault.forget(canonicalKey);
  } else {
    const deletion = await deleteStoredKeyControlled(canonicalKey);
    if (deletion.status === 'pending') return pendingDeletionResponse(res, 'output');
    fileVault.forget(canonicalKey);
  }

  jobManager.markOutputDeleted(job.id);
  await markOutputDeleted(job.id);
  res.status(200).json({ success: true, deletionStatus: 'deleted', outputAvailable: false });
});

/**
 * DELETE /api/jobs
 * Clears the user's conversion history records. Stored files stay in the vault (PRD §7.3).
 */
router.delete('/', identifyUser, requireAuth, async (req, res) => {
  const removed = jobManager.removeInactiveJobs(req.userId);
  const recordedRemoved = await deleteInactiveRecorded(req.userId);

  res.status(200).json({
    success: true,
    removedCount: Math.max(removed.length, recordedRemoved),
    message: 'History records cleared. Stored files remain in your vault.',
  });
});

/**
 * DELETE /api/jobs/:jobId
 * Deletes one history record. Stored files stay in the vault (PRD §7.3).
 */
router.delete('/:jobId', identifyUser, requireAuth, validateJobId, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    if (ACTIVE_STATUSES.includes(recorded.status)) {
      return res.status(409).json({
        error: 'JOB_ACTIVE',
        message: 'Cancel the conversion before deleting this entry.',
      });
    }
    await deleteRecordedByJobId(recorded.jobId, req.userId);
    return res.status(200).json({
      success: true,
      deletedId: recorded.jobId,
      message: 'History entry deleted. Stored files remain in your vault.',
    });
  }

  if (ACTIVE_STATUSES.includes(job.status)) {
    return res.status(409).json({
      error: 'JOB_ACTIVE',
      message: 'Cancel the conversion before deleting this entry.',
    });
  }

  jobManager.removeJob(job.id);
  await deleteRecordedByJobId(job.id, req.userId);
  res.status(200).json({
    success: true,
    deletedId: job.id,
    message: 'History entry deleted. Stored files remain in your vault.',
  });
});

export default router;
