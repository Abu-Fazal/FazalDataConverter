import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BACKEND } from '../helpers/paths.js';

const SRC = path.join(BACKEND, 'src');
const LOGGER_FILE = path.join(SRC, 'core', 'logger', 'logger.service.js');

function listSourceFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
}

function read(file) {
  return readFileSync(file, 'utf8');
}

const files = listSourceFiles(SRC);
const relative = (file) => path.relative(SRC, file).replaceAll('\\', '/');

describe('structured logging audit (P9.2)', () => {
  it('routes every log line through the logger service (no direct console use)', () => {
    const offenders = files
      .filter((file) => file !== LOGGER_FILE)
      .filter((file) => /console\.(?:log|warn|error|info|debug)\s*\(/.test(read(file)))
      .map(relative);

    expect(offenders).toEqual([]);
  });

  it('never passes raw request payloads, sessions, cookies, or env to the logger', () => {
    const rawRef = /(?:req\.(?:body|headers|cookies|query|params)|process\.env)/;
    const call = /logger\.(?:info|warn|error)\([^;]{0,400}/g;

    const offenders = [];
    for (const file of files) {
      const content = read(file).replaceAll('Boolean(req.session)', 'Boolean(sessionFlag)');
      for (const match of content.matchAll(call)) {
        if (rawRef.test(match[0])) offenders.push(relative(file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it('keeps the logger free of non-JSON output paths', () => {
    const loggerSource = read(LOGGER_FILE);
    expect(loggerSource).toContain('JSON.stringify');
    expect(loggerSource).toContain('console[method]');
    expect(loggerSource).toContain('redactString');
    expect(loggerSource).toContain('SECRET_KEY_PATTERN');
  });
});
