// Standard lightweight logger for dev & prod
const isDev = process.env.NODE_ENV !== 'production';

// Key-level rules: any metadata key matching this is redacted outright. Booleans
// are exempt because a flag like `hasToken` can never carry the secret itself.
const SECRET_KEY_PATTERN =
  /(secret|password|passwd|token|authorization|cookie|credential|access[_-]?key|private[_-]?key|session(?:id)?|dsn|api[_-]?key|e-?mail|otp)/i;
const REDACTED = '[REDACTED]';

// Value-level rules: scrub credentials embedded inside otherwise harmless strings.
const MONGO_URI_CREDENTIALS = /(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/gi;
const URL_SECRET_PARAM =
  /([?&](?:token|access[_-]?token|id[_-]?token|key|api[_-]?key|signature|sig|code|password|credential|secret)=)[^&\s#]+/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_SHAPE = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;

/** Scrubs credentials embedded in strings (connection URIs, URLs, tokens). */
export function redactString(value) {
  if (typeof value !== 'string' || value.length === 0) return value;
  return value
    .replace(MONGO_URI_CREDENTIALS, `$1${REDACTED}@`)
    .replace(URL_SECRET_PARAM, `$1${REDACTED}`)
    .replace(BEARER_TOKEN, `Bearer ${REDACTED}`)
    .replace(JWT_SHAPE, REDACTED);
}

/** Deep-copies log metadata, replacing secret-looking keys and values. */
export function redactMeta(value, depth = 0, seen = new WeakSet()) {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[Truncated]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactMeta(item, depth + 1, seen));
  }

  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] =
      typeof item !== 'boolean' && SECRET_KEY_PATTERN.test(key)
        ? REDACTED
        : redactMeta(item, depth + 1, seen);
  }
  return output;
}

/** Serializes one structured log line with all redaction applied. */
export function formatLogEntry(level, msg, meta = {}) {
  return JSON.stringify({
    level,
    timestamp: new Date().toISOString(),
    message: redactString(msg),
    ...redactMeta(meta),
  });
}

function emit(level, method) {
  return (msg, meta = {}) => console[method](formatLogEntry(level, msg, meta));
}

export const logger = {
  info: emit('info', 'log'),
  warn: emit('warn', 'warn'),
  error: emit('error', 'error'),
};

export { isDev };
