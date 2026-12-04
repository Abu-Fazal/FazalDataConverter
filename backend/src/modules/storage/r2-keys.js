import path from 'path';

/**
 * Object-key conventions for Cloudflare R2 (TRD §9.8).
 * Keys are namespaced by role and owner so deletes and audits can never touch
 * another user's objects:
 *   originals/{ownerId|guest}/{jobId}/{fileName}
 *   outputs/{ownerId|guest}/{jobId}/{fileName}
 */

const OBJECT_KEY_PATTERN = /^(originals|outputs|conversions)\//;

export function isObjectKey(value) {
  return typeof value === 'string' && OBJECT_KEY_PATTERN.test(value);
}

function ownerSegment(ownerId) {
  return ownerId == null || ownerId === '' ? 'guest' : String(ownerId);
}

export function safeObjectName(fileName, fallback = 'file') {
  const base = path
    .basename(String(fileName || fallback))
    .replace(/[^\w.\-() ]+/g, '_')
    .slice(0, 160);
  return base && base !== '.' && base !== '..' ? base : fallback;
}

export function originalKey({ ownerId, jobId, fileName }) {
  return `originals/${ownerSegment(ownerId)}/${jobId}/${safeObjectName(fileName, 'source')}`;
}

export function outputKey({ ownerId, jobId, fileName }) {
  return `outputs/${ownerSegment(ownerId)}/${jobId}/${safeObjectName(fileName, 'output')}`;
}
