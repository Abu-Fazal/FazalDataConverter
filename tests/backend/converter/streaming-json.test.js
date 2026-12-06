import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { writeJsonToFile } from '../../../backend/src/modules/converter/streamingJson.js';

const tempDirs = [];

async function tempFile(name = 'out.json') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fdc-streaming-json-'));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(async () => {
  while (tempDirs.length) {
    await fs.rm(tempDirs.pop(), { recursive: true, force: true });
  }
});

async function streamToString(value, options = {}) {
  const filePath = await tempFile();
  await writeJsonToFile(value, filePath, options);
  return fs.readFile(filePath, 'utf8');
}

describe('writeJsonToFile', () => {
  it('matches JSON.stringify(value, null, 2) for nested structures', async () => {
    const value = {
      schemaVersion: '1.0.0',
      workbook: { name: 'book.xlsx', sheetCount: 2, dateSystem: '1900' },
      sheets: [
        {
          name: 'Sheet1',
          rows: [
            { index: 1, cells: [{ address: 'A1', value: 'Name', type: 'string', formula: null, style: null }] },
            { index: 2, cells: [{ address: 'A2', value: 42, type: 'number', formula: '=B1+1', style: { bold: true } }] },
          ],
          mergedRanges: [],
          metadata: {},
        },
      ],
      tags: ['a', 'b'],
      count: 3,
      active: true,
      empty: [],
      blank: {},
      nothing: null,
    };

    expect(await streamToString(value)).toBe(JSON.stringify(value, null, 2));
  });

  it('escapes strings and numbers exactly like JSON.stringify', async () => {
    const value = {
      quote: 'he said "hi"',
      backslash: 'C:\\temp\\file',
      newline: 'line1\nline2',
      tab: 'a\tb',
      unicode: 'café — 日本語',
      control: `bell\u0007end`,
      nan: Number.NaN,
      infinity: Number.POSITIVE_INFINITY,
      negativeZero: -0,
      exponent: 1.5e21,
    };

    expect(await streamToString(value)).toBe(JSON.stringify(value, null, 2));
  });

  it('omits undefined object keys and nulls undefined array items', async () => {
    const value = {
      keep: 1,
      drop: undefined,
      fn: () => 'x',
      list: [1, undefined, 3],
    };

    expect(await streamToString(value)).toBe(JSON.stringify(value, null, 2));
  });

  it('round-trips and stays identical across many stream flushes', async () => {
    const value = {
      rows: Array.from({ length: 20000 }, (_, index) => ({
        index,
        name: `Customer ${index}`,
        amount: index * 1.25,
        note: 'x'.repeat(40),
      })),
    };

    const text = await streamToString(value);
    // Large enough to force several internal flushes past the 1 MB threshold.
    expect(text.length).toBeGreaterThan(2 * 1024 * 1024);
    expect(text).toBe(JSON.stringify(value, null, 2));
    expect(JSON.parse(text)).toEqual(value);
  });

  it('honours a custom indent width', async () => {
    const value = { a: [1, 2], b: { c: 3 } };
    expect(await streamToString(value, { indent: 4 })).toBe(JSON.stringify(value, null, 4));
    expect(await streamToString(value, { indent: 0 })).toBe(JSON.stringify(value, null, 0));
  });
});
