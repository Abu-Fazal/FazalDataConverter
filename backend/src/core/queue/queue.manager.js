import { logger } from '../logger/logger.service.js';
import { purgeTempFile } from '../../modules/storage/cleanup.service.js';

/**
 * In-memory / DB-backed Job Manager (TRD §7.15)
 * Handles job progress tracking (0-100%), status polling, and user cancellations.
 */
class JobManager {
  constructor() {
    this.jobs = new Map();
  }

  createJob(jobId, details = {}) {
    const job = {
      id: jobId,
      status: 'pending', // 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled'
      progress: 0,
      stage: 'Initiating',
      originalFileName: details.originalFileName || 'unknown',
      sourceFormat: details.sourceFormat || 'unknown',
      targetFormat: details.targetFormat || 'unknown',
      fileSizeBytes: details.fileSizeBytes || 0,
      tempFilePath: details.tempFilePath || null,
      // Canonical R2 object keys once the bytes leave the local temp dir (P2.2).
      r2OriginalKey: details.r2OriginalKey || null,
      r2ConvertedKey: details.r2ConvertedKey || null,
      userId: details.userId ?? null,
      // Guest jobs are bound to the session that uploaded the source (P6.1).
      sessionId: details.sessionId || null,
      request: details.request || null,
      // false when the save was refused by the history/quota limits (TRD §9.7);
      // the job still runs, it just never becomes a permanent record.
      saved: details.saved !== false,
      result: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      lastHeartbeatAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.jobs.set(jobId, job);
    logger.info('Async conversion job created', { jobId, userId: job.userId || 'guest' });
    return job;
  }

  /**
   * Returns the owner userId of a job (null for guest jobs).
   */
  getJobOwnerId(jobId) {
    const job = this.jobs.get(jobId);
    return job ? (job.userId ?? null) : null;
  }

  updateProgress(jobId, progress, stage) {
    const job = this.jobs.get(jobId);
    if (!job || job.status === 'cancelled' || job.status === 'completed' || job.status === 'failed') return;

    job.status = progress >= 100 ? 'completed' : 'processing';
    job.progress = Math.min(100, Math.max(0, progress));
    if (stage) job.stage = stage;
    if (!job.startedAt) job.startedAt = new Date().toISOString();
    job.lastHeartbeatAt = new Date().toISOString();
    job.updatedAt = job.lastHeartbeatAt;
  }

  setOriginalObjectKey(jobId, key) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.r2OriginalKey = key || null;
    job.updatedAt = new Date().toISOString();
    return job;
  }

  setOutputObjectKey(jobId, key) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.r2ConvertedKey = key || null;
    job.updatedAt = new Date().toISOString();
    return job;
  }

  completeJob(jobId, result) {
    const job = this.jobs.get(jobId);
    if (!job || ['completed', 'failed', 'cancelled'].includes(job.status)) return;

    const finishedAt = new Date().toISOString();
    job.status = 'completed';
    job.progress = 100;
    job.stage = 'Completed';
    job.result = result;
    job.finishedAt = finishedAt;
    job.lastHeartbeatAt = finishedAt;
    job.updatedAt = finishedAt;
    logger.info('Async job marked complete', { jobId });
  }

  failJob(jobId, errorMessage, result = null) {
    const job = this.jobs.get(jobId);
    if (!job || ['completed', 'cancelled'].includes(job.status)) return;

    const finishedAt = new Date().toISOString();
    job.status = 'failed';
    job.error = errorMessage;
    job.stage = 'Failed';
    job.finishedAt = finishedAt;
    job.lastHeartbeatAt = finishedAt;
    if (result !== null) job.result = result;
    job.updatedAt = finishedAt;
    logger.error('Async job failed', { jobId, error: errorMessage });
  }

  async cancelJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job || !['pending', 'processing'].includes(job.status)) return null;

    const finishedAt = new Date().toISOString();
    job.status = 'cancelled';
    job.stage = 'Cancelled by user';
    job.finishedAt = finishedAt;
    job.lastHeartbeatAt = finishedAt;
    job.updatedAt = finishedAt;

    if (job.tempFilePath) {
      await purgeTempFile(job.tempFilePath);
    }

    logger.info('Async job cancelled by user', { jobId });
    return job;
  }

  /**
   * Releases a guest job's converted output after it has been downloaded
   * (PRD §9.3: guest temporary files are removed after conversion).
   */
  async consumeOutput(jobId) {
    const job = this.jobs.get(jobId);
    if (!job || !job.result || job.userId != null) return;

    if (job.result.outputPath) {
      await purgeTempFile(job.result.outputPath);
    }

    if (job.tempFilePath && !this.hasActiveJobForSource(job.tempFilePath)) {
      await purgeTempFile(job.tempFilePath);
    }

    job.result.payload = null;
    job.result.downloadedAt = new Date().toISOString();
    job.updatedAt = new Date().toISOString();
  }

  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  removeJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    this.jobs.delete(jobId);
    return job;
  }

  removeInactiveJobs(ownerId) {
    const removed = [];
    for (const [jobId, job] of this.jobs) {
      const owned = ownerId == null
        ? job.userId == null
        : String(job.userId) === String(ownerId);
      const inactive = ['completed', 'failed', 'cancelled'].includes(job.status);
      if (owned && inactive) {
        removed.push(job);
        this.jobs.delete(jobId);
      }
    }
    return removed;
  }

  markSourceDeleted(filePath) {
    if (!filePath) return;
    const deletedAt = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if (job.tempFilePath === filePath) job.originalDeletedAt = deletedAt;
    }
  }

  markOutputDeleted(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return null;
    job.outputDeletedAt = new Date().toISOString();
    if (job.result) {
      job.result.payload = null;
    }
    return job;
  }

  listJobs(ownerId) {
    return [...this.jobs.values()]
      .filter((job) =>
        ownerId == null ? job.userId == null : String(job.userId) === String(ownerId),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Admin-only: every job across all owners, newest first (metadata access, PRD §8.2).
   */
  listAllJobs() {
    return [...this.jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  hasActiveJobForSource(filePath) {
    return [...this.jobs.values()].some(
      (job) => job.tempFilePath === filePath && ['pending', 'processing'].includes(job.status),
    );
  }
}

export const jobManager = new JobManager();
