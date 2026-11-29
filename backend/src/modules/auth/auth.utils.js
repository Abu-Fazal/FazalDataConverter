import { randomBytes } from 'node:crypto';

export function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function describeDevice(userAgent = '') {
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Chrome\//.test(userAgent)
      ? 'Chrome'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(userAgent)
    ? 'Windows'
    : /Mac OS X/.test(userAgent)
      ? 'macOS'
      : /Android/.test(userAgent)
        ? 'Android'
        : /iPhone|iPad/.test(userAgent)
          ? 'iOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'Device';
  return `${browser} on ${os}`;
}

/**
 * Only same-origin absolute paths are allowed as post-login destinations,
 * otherwise the OAuth callback could be abused as an open redirect.
 */
export function sanitizeReturnTo(value, fallback = '/converter') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  return trimmed;
}

export function createOAuthState() {
  return randomBytes(24).toString('hex');
}