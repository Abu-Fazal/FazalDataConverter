// Standard lightweight logger for dev & prod
const isDev = process.env.NODE_ENV !== 'production';

const SECRET_KEY_PATTERN =
  /(secret|password|passwd|token|authorization|cookie|credential|access[_-]?key|private[_-]?key)/i;
const REDACTED = '[REDACTED]';

/** Deep-copies log metadata, replacing values under secret-looking keys. */
export function redactMeta(value, depth = 0, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[Truncated]';
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactMeta(item, depth + 1, seen));
  }

  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = SECRET_KEY_PATTERN.test(key) ? REDACTED : redactMeta(item, depth + 1, seen);
  }
  return output;
}

function emit(level, write) {
  return (msg, meta = {}) => {
    const payload = {
      level,
      timestamp: new Date().toISOString(),
      message: msg,
      ...redactMeta(meta),
    };
    write(JSON.stringify(payload));
  };
}

export const logger = {
  info: emit('info', console.log),
  warn: emit('warn', console.warn),
  error: emit('error', console.error),
};

export { isDev };
