import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../../core/config/backend.config.js';
import { logger } from '../../core/logger/logger.service.js';
import { adminStore } from '../admin/adminStore.js';

/**
 * Quarantine storage for suspicious uploads (TRD §12.2). Files land outside the
 * temp-processing tree and no route ever serves them back to a client.
 */
export function quarantineDirectory() {
  return path.resolve(config.tempStoragePath, '..', 'quarantine');
}

function safeStoredName(originalName, filePath) {
  const base = path.basename(String(originalName || filePath || 'upload.bin'));
  const sanitized = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-120);
  return sanitized || 'upload.bin';
}

/** Moves an upload into quarantine with a metadata sidecar. */
export async function quarantineFile({
  filePath,
  originalName = '',
  reason = 'Suspicious content detected.',
  signals = [],
  ownerId = null,
  sessionId = null,
}) {
  const directory = quarantineDirectory();
  await fs.mkdir(directory, { recursive: true });

  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeStoredName(originalName, filePath)}`;
  const storedPath = path.join(directory, storedName);

  try {
    await fs.rename(filePath, storedPath);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fs.copyFile(filePath, storedPath);
    await fs.unlink(filePath);
  }

  const metadata = {
    storedName,
    originalName: path.basename(String(originalName || filePath)),
    reason,
    signals,
    ownerId: ownerId == null ? null : String(ownerId),
    sessionId: sessionId == null ? null : String(sessionId),
    quarantinedAt: new Date().toISOString(),
  };

  await fs.writeFile(`${storedPath}.meta.json`, JSON.stringify(metadata, null, 2), 'utf8');
  logger.warn('Suspicious upload quarantined', { storedName, reason, signalIds: signals.map((s) => s.id) });

  return { ...metadata, storedPath };
}

/** Removes quarantine files older than the configured retention window. */
export async function sweepQuarantine({
  now = Date.now(),
  maxAgeMs = adminStore.getSettings().quarantineHours * 60 * 60 * 1000,
  directory = quarantineDirectory(),
} = {}) {
  const summary = { scanned: 0, removed: 0, kept: 0, errors: 0 };

  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.warn('Quarantine sweep could not read the directory', { directory, error: error.message });
    }
    return summary;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const filePath = path.join(directory, entry.name);
    summary.scanned += 1;

    try {
      const stat = await fs.stat(filePath);
      if (now - stat.mtimeMs <= maxAgeMs) {
        summary.kept += 1;
        continue;
      }
      await fs.unlink(filePath);
      summary.removed += 1;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      summary.errors += 1;
      logger.warn('Quarantine cleanup failed', { filePath, error: error.message });
    }
  }

  if (summary.removed > 0 || summary.errors > 0) {
    logger.info('Quarantine sweep finished', summary);
  }
  return summary;
}
