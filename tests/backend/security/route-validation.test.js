import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../backend/src/modules',
);

function routeFiles() {
  const files = [];
  for (const entry of fs.readdirSync(MODULES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(MODULES_DIR, entry.name);
    for (const file of fs.readdirSync(dir)) {
      if (file.endsWith('.routes.js')) files.push(path.join(dir, file));
    }
  }
  return files;
}

const ROUTE_SPLIT = /\nrouter\.(?:get|post|put|patch|delete)\(/;
const USES_REQUEST_INPUT = /req\.(body|query|params)\b/;
const VALIDATES_INPUT = /safeParse|validateJobId/;

describe('route validation coverage (P6.5)', () => {
  const files = routeFiles();

  it('finds every module route file', () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  it('gives every route that reads request input a Zod validation path', () => {
    const offenders = [];

    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      const segments = source.split(ROUTE_SPLIT).slice(1);
      const routes = source.match(/router\.(get|post|put|patch|delete)\(/g) || [];

      for (let index = 0; index < routes.length; index += 1) {
        const segment = segments[index] || '';
        if (!USES_REQUEST_INPUT.test(segment)) continue;
        if (!VALIDATES_INPUT.test(segment)) {
          const routeName = routes[index] || `route#${index}`;
          offenders.push(`${path.relative(MODULES_DIR, file)} → ${routeName}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
