/**
 * P2.1 verification — live Cloudflare R2 round-trip (non-destructive).
 *
 * Uploads a single uniquely-named test object, then head/download/presign-fetch,
 * then deletes ONLY that object. Never touches user data or other bucket keys.
 *
 * Run from repo root once the AWS SDK is installed and R2 creds are in .env:
 *   node scripts/testing/verify-p2-1.mjs
 */
import crypto from 'node:crypto';
import { r2Storage } from '../../backend/src/modules/storage/cloudflare-r2.service.js';

const result = { ok: false, steps: [], autoDeleted: false };

function step(name, details = {}) {
  result.steps.push({ name, ok: true, ...details });
  console.log(`  ok  ${name}`, details);
}

function fail(reason) {
  result.ok = false;
  result.reason = reason;
  console.error(`  !!  ${reason}`);
}

let testKey = null;

try {
  if (!r2Storage.isConfigured) {
    fail(
      'R2 is not configured (R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY missing).',
    );
    process.exitCode = 1;
  } else {
    const stamp = Date.now();
    const rand = crypto.randomBytes(6).toString('hex');
    testKey = `conversions/verify-p2-1-${stamp}-${rand}.txt`;
    const body = Buffer.from(`p2-1 round trip ${stamp} ${rand}\n`, 'utf8');

    const uploaded = await r2Storage.uploadFile(testKey, body, 'text/plain', {
      verify: 'p2-1',
      createdAt: new Date().toISOString(),
    });
    if (uploaded.isSimulated) throw new Error('uploadFile fell back to simulated mode');
    if (uploaded.sizeBytes !== body.length) throw new Error('upload size mismatch');
    step('upload', { key: uploaded.key, sizeBytes: uploaded.sizeBytes });

    const head = await r2Storage.headObject(testKey);
    if (!head) throw new Error('headObject returned null after upload');
    if (head.sizeBytes !== body.length) throw new Error('head size mismatch');
    step('head', { sizeBytes: head.sizeBytes, contentType: head.contentType });

    const downloaded = await r2Storage.downloadFile(testKey);
    if (!downloaded || !downloaded.equals(body)) throw new Error('download bytes mismatch');
    step('download', { sizeBytes: downloaded.length });

    const url = await r2Storage.getPresignedDownloadUrl(testKey, 300);
    if (!/^https?:/.test(url)) throw new Error('presigned URL is not absolute');
    const response = await fetch(url);
    if (!response.ok) throw new Error(`presigned GET returned ${response.status}`);
    const fetched = Buffer.from(await response.arrayBuffer());
    if (!fetched.equals(body)) throw new Error('presigned GET bytes mismatch');
    step('presigned-get', { status: response.status, sizeBytes: fetched.length });

    const deleted = await r2Storage.deleteFile(testKey);
    if (!deleted.success) throw new Error('deleteFile not successful');
    result.autoDeleted = true;
    step('delete', { key: deleted.key });

    const gone = await r2Storage.headObject(testKey);
    if (gone !== null) throw new Error('object still present after delete');
    step('head-after-delete', { present: false });

    result.ok = true;
  }
} catch (error) {
  fail(error.message);
  if (error.code === 'ERR_MODULE_NOT_FOUND' || /@aws-sdk/.test(error.message)) {
    result.reason =
      'AWS SDK not installed. Run: npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner --workspace=backend';
  }
  // Best-effort cleanup of OUR test object only.
  if (testKey && !result.autoDeleted) {
    try {
      await r2Storage.deleteFile(testKey);
      result.autoDeleted = true;
    } catch {
      // ignore cleanup failure; surfaced via autoDeleted flag
    }
  }
  process.exitCode = 1;
}

console.log(JSON.stringify(result, null, 2));
