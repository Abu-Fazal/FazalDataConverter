import mongoose from 'mongoose';
import { config } from '../config/backend.config.js';
import { r2Storage } from '../../modules/storage/cloudflare-r2.service.js';
import { logger } from '../logger/logger.service.js';

const CHECK_TIMEOUT_MS = 3000;

function withTimeout(promise, timeoutMs, message) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function checkDatabase() {
  if (!config.mongoUri) {
    return { status: 'not_configured' };
  }

  const { readyState, db } = mongoose.connection;
  if (readyState !== 1 || !db) {
    return { status: 'down', detail: `MongoDB readyState ${readyState}` };
  }

  try {
    await withTimeout(db.admin().ping(), CHECK_TIMEOUT_MS, 'MongoDB ping timed out');
    return { status: 'up' };
  } catch (error) {
    logger.error('Health check: MongoDB ping failed', { error: error.message });
    return { status: 'down', detail: error.message };
  }
}

export async function checkStorage() {
  if (!r2Storage.isConfigured) {
    return { status: 'not_configured' };
  }

  try {
    await r2Storage.checkConnection(CHECK_TIMEOUT_MS);
    return { status: 'up' };
  } catch (error) {
    logger.error('Health check: Cloudflare R2 unreachable', { error: error.message });
    return { status: 'down', detail: error.message };
  }
}

/**
 * Dependency health for monitoring probes and the post-deploy smoke test.
 * Unconfigured dependencies (local/dev/simulated mode) are reported but do not
 * mark the service unhealthy; any configured dependency that fails does.
 */
export async function runHealthChecks() {
  const [database, storage] = await Promise.all([checkDatabase(), checkStorage()]);
  const checks = { database, storage };
  const status = Object.values(checks).some((check) => check.status === 'down')
    ? 'unhealthy'
    : 'ok';
  return { status, checks };
}
