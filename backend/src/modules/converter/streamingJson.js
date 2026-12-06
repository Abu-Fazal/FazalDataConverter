import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';

const DEFAULT_INDENT = 2;
// Chunks are buffered in memory up to ~1 MB before being handed to the stream,
// which keeps the writer fast while bounding peak heap regardless of output size.
const FLUSH_THRESHOLD_BYTES = 1 << 20;

/**
 * Streams `value` to `filePath` as pretty-printed JSON, byte-for-byte identical
 * to `JSON.stringify(value, null, indent)`.
 *
 * This exists so large outputs (e.g. Workbook JSON at 50 MB, whose single
 * `JSON.stringify` string would exceed V8's ~512 MB limit) can be written
 * incrementally without ever materialising the whole document in memory.
 * The traversal uses an explicit work stack (not recursion) so deeply nested or
 * very wide data cannot overflow the call stack, and it honours stream
 * backpressure via `drain`.
 */
export async function writeJsonToFile(value, filePath, { indent = DEFAULT_INDENT } = {}) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });

  const compact = indent <= 0;
  const unit = compact ? '' : ' '.repeat(indent);
  const indentCache = [];
  const indentFor = (depth) => {
    if (indentCache[depth] === undefined) indentCache[depth] = unit.repeat(depth);
    return indentCache[depth];
  };
  // JSON.stringify emits no newlines and no space after ':' when indent is 0.
  const line = (depth) => (compact ? '' : `\n${indentFor(depth)}`);
  const colon = compact ? ':' : ': ';

  const keyCache = new Map();
  const keyText = (key) => {
    let text = keyCache.get(key);
    if (text === undefined) {
      text = JSON.stringify(key);
      keyCache.set(key, text);
    }
    return text;
  };

  const stream = fs.createWriteStream(filePath, {
    encoding: 'utf8',
    highWaterMark: FLUSH_THRESHOLD_BYTES,
  });

  let streamError = null;
  stream.on('error', (error) => {
    streamError = error;
  });

  let parts = [];
  let pending = 0;

  const push = (token) => {
    if (token === null || token === undefined || token === '') return;
    parts.push(token);
    pending += token.length;
  };

  const flush = async () => {
    if (streamError) throw streamError;
    if (pending === 0) return;
    const chunk = parts.join('');
    parts = [];
    pending = 0;
    if (!stream.write(chunk, 'utf8')) {
      await new Promise((resolve, reject) => {
        const onDrain = () => {
          stream.off('error', onError);
          resolve();
        };
        const onError = (error) => {
          stream.off('drain', onDrain);
          reject(error);
        };
        stream.once('drain', onDrain);
        stream.once('error', onError);
      });
    }
  };

  const close = () => new Promise((resolve, reject) => {
    const onFinish = () => {
      stream.off('error', onError);
      resolve();
    };
    const onError = (error) => {
      stream.off('finish', onFinish);
      reject(error);
    };
    stream.once('finish', onFinish);
    stream.once('error', onError);
    stream.end();
  });

  const isContainer = (v) => v !== null && typeof v === 'object';
  // Mirrors JSON.stringify for scalars: NaN/Infinity -> null, undefined in an
  // array element -> null, functions/symbols -> null (objects pre-filter them).
  const scalarText = (v) => {
    const text = JSON.stringify(v);
    return text === undefined ? 'null' : text;
  };

  // Work stack. A string entry is emitted verbatim; an object entry describes a
  // value to serialise (`kind: 'value'`) or a collection to continue emitting.
  const stack = [{ kind: 'value', value, depth: 0 }];

  try {
    while (stack.length) {
      const task = stack.pop();

      if (typeof task === 'string') {
        push(task);
      } else if (task.kind === 'array') {
        const { array, depth } = task;
        if (task.index >= array.length) continue;

        const index = task.index;
        const child = array[index];
        const lead = `${index === 0 ? '' : ','}${line(depth + 1)}`;

        task.index = index + 1;
        stack.push(task);
        if (isContainer(child)) {
          stack.push({ kind: 'value', value: child, depth: depth + 1 });
          stack.push(lead);
        } else {
          stack.push(lead + scalarText(child));
        }
      } else if (task.kind === 'object') {
        const { object, keys, depth } = task;
        if (task.index >= keys.length) continue;

        const index = task.index;
        const key = keys[index];
        const child = object[key];
        const prefix = `${index === 0 ? '' : ','}${line(depth + 1)}${keyText(key)}${colon}`;

        task.index = index + 1;
        stack.push(task);
        if (isContainer(child)) {
          stack.push({ kind: 'value', value: child, depth: depth + 1 });
          stack.push(prefix);
        } else {
          stack.push(prefix + scalarText(child));
        }
      } else {
        // kind === 'value'
        const v = task.value;
        const depth = task.depth;

        if (!isContainer(v)) {
          push(scalarText(v));
        } else if (Array.isArray(v)) {
          if (v.length === 0) {
            push('[]');
          } else {
            push('[');
            stack.push(`${line(depth)}]`);
            stack.push({ kind: 'array', array: v, index: 0, depth });
          }
        } else {
          const keys = Object.keys(v).filter((key) => {
            const child = v[key];
            return child !== undefined && typeof child !== 'function' && typeof child !== 'symbol';
          });
          if (keys.length === 0) {
            push('{}');
          } else {
            push('{');
            stack.push(`${line(depth)}}`);
            stack.push({ kind: 'object', object: v, keys, index: 0, depth });
          }
        }
      }

      if (pending >= FLUSH_THRESHOLD_BYTES) await flush();
    }

    await flush();
    await close();
  } catch (error) {
    stream.destroy();
    throw error;
  }
}
