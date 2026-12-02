import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { requireAuth } from '../../core/middleware/authorization.middleware.js';
import { identifyUser, requireJobOwnership } from '../../core/middleware/authentication.middleware.js';
import { jobManager } from '../../core/queue/queue.manager.js';
import { fileVault } from '../storage/storage.service.js';
import { purgeTempFile } from '../storage/cleanup.service.js';
import { markFileDeleted } from '../storage/file.repository.js';
import {
  deleteInactiveRecorded,
  deleteRecordedByJobId,
  markOriginalDeleted,
  markOutputDeleted,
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

function publicResult(result) {
  if (!result) return null;
  const { payload, outputPath, ...visible } = result;
  return visible;
}

function originalAvailable(job) {
  if (job.originalDeletedAt || !job.tempFilePath) return false;
  return fileVault.has(job.tempFilePath);
}

function outputAvailable(job) {
  if (job.outputDeletedAt || !job.result) return false;
  if (job.result.outputPath) return fileVault.has(job.result.outputPath);
  return job.result.payload != null;
}

function localObjectExists(key) {
  if (!key || String(key).startsWith('memory:')) return false;
  try {
    return fs.existsSync(key);
  } catch {
    return false;
  }
}

function recordedAvailability(doc) {
  return {
    originalAvailable: !doc.originalDeletedAt && localObjectExists(doc.r2OriginalKey),
    outputAvailable: !doc.outputDeletedAt && localObjectExists(doc.r2ConvertedKey),
  };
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
    progress: doc.status === 'completed' ? 100 : 0,
    stage:
      doc.status === 'completed'
        ? 'Completed'
        : doc.status === 'failed'
          ? 'Failed'
          : doc.status === 'cancelled'
            ? 'Cancelled by user'
            : 'Queued',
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
router.get('/status/:jobId', identifyUser, requireJobOwnership, (req, res) => {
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
router.get('/download/:jobId', identifyUser, requireJobOwnership, async (req, res) => {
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

    return res.download(recorded.r2ConvertedKey, path.basename(outputName), (error) => {
      if (error && !res.headersSent) {
        res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the converted file.' });
      }
    });
  }

  if (job.status !== 'completed' || !job.result || job.outputDeletedAt) {
    return res.status(409).json({
      error: 'OUTPUT_NOT_READY',
      message: 'The converted output is not available for this job.',
    });
  }

  const { payload, outputPath, filename, mimeType } = job.result;
  const safeName = path.basename(filename || 'converted-output');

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
router.get('/original/:jobId', identifyUser, requireJobOwnership, async (req, res) => {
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

    return await res.download(
      recorded.r2OriginalKey,
      path.basename(recorded.originalFileName),
      (error) => {
        if (error && !res.headersSent) {
          res.status(500).json({ error: 'DOWNLOAD_FAILED', message: 'Could not stream the original file.' });
        }
      }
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
router.post('/cancel/:jobId', identifyUser, requireJobOwnership, async (req, res) => {
  const { jobId } = req.params;
  const job = req.job || jobManager.getJob(jobId);

  if (!job) {
    return res.status(409).json({
      error: 'JOB_NOT_CANCELLABLE',
      message: 'This conversion has already finished.',
    });
  }

  if (!ACTIVE_STATUSES.includes(job.status)) {
    return res.status(409).json({
      error: 'JOB_NOT_CANCELLABLE',
      message: 'Only queued or in-progress jobs can be cancelled.',
    });
  }

  const cancelledJob = await jobManager.cancelJob(jobId);
  await persistJob(cancelledJob);

  res.status(200).json({
    success: true,
    message: 'Conversion job has been cancelled and temporary storage purged.',
    job: {
      id: cancelledJob.id,
      status: cancelledJob.status,
    },
  });
});

/**
 * DELETE /api/jobs/:jobId/original
 * Permanently deletes only the stored original file (PRD §7.4).
 */
router.delete('/:jobId/original', identifyUser, requireAuth, requireJobOwnership, async (req, res) => {
  const job = req.job || jobManager.getJob(req.params.jobId);

  if (!job) {
    const recorded = req.recordedConversion;
    if (!recorded.originalDeletedAt && localObjectExists(recorded.r2OriginalKey)) {
      await purgeTempFile(recorded.r2OriginalKey);
    }
    await markOriginalDeleted(recorded.jobId);
    await markFileDeleted(recorded.r2OriginalKey);
    return res.status(200).json({ success: true, originalAvailable: false });
  }

  if (job.tempFilePath) {
    if (fileVault.has(job.tempFilePath)) {
      const result = await fileVault.remove(job.tempFilePath);
      if (!result.removed && result.reason === 'PURGE_FAILED') {
        return res.status(500).json({
          error: 'PURGE_FAILED',
          message: 'The original file could not be deleted. Please retry.',
        });
      }
    } else {
      await purgeTempFile(job.tempFilePath);
    }
    jobManager.markSourceDeleted(job.tempFilePath);
    await markOriginalDeleted(job.id);
    await markFileDeleted(job.tempFilePath);
  }

  res.status(200).json({ success: true, originalAvailable: false });
});

/**
 * DELETE /api/jobs/:jobId/output
 * Permanently deletes only the converted output (PRD §7.4).
 */
router.delete('/:jobId/output', identifyUser, requireAuth, requireJobOwnership, async (req, res) => {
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
    if (!recorded.outputDeletedAt && localObjectExists(recorded.r2ConvertedKey)) {
      await purgeTempFile(recorded.r2ConvertedKey);
    }
    await markOutputDeleted(recorded.jobId);
    await markFileDeleted(recorded.r2ConvertedKey);
    return res.status(200).json({ success: true, outputAvailable: false });
  }

  if (!outputAvailable(job)) {
    return res.status(409).json({
      error: 'OUTPUT_UNAVAILABLE',
      message: 'There is no stored converted output for this entry.',
    });
  }

  if (job.result?.outputPath) {
    const result = await fileVault.remove(job.result.outputPath);
    if (!result.removed && result.reason === 'PURGE_FAILED') {
      return res.status(500).json({
        error: 'PURGE_FAILED',
        message: 'The converted output could not be deleted. Please retry.',
      });
    }
  } else {
    await fileVault.remove(`memory:${job.id}`);
  }

  jobManager.markOutputDeleted(job.id);
  await markOutputDeleted(job.id);
  if (job.result?.outputPath) await markFileDeleted(job.result.outputPath);
  res.status(200).json({ success: true, outputAvailable: false });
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
router.delete('/:jobId', identifyUser, requireAuth, requireJobOwnership, async (req, res) => {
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
