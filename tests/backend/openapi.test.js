import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { openApiSpec } from '../../backend/src/core/docs/openapi.js';
import { API_CONTRACT } from '../helpers/api-contract.js';

const normalize = (route) => route.replace(/:([A-Za-z0-9_]+)/g, '{$1}');

const contractRoutes = new Set(Object.keys(API_CONTRACT).map(normalize));
const specRoutes = new Set();
for (const [path, operations] of Object.entries(openApiSpec.paths)) {
  for (const method of Object.keys(operations)) {
    specRoutes.add(`${method.toUpperCase()} ${path}`);
  }
}

function collectRefs(node, refs = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRefs(item, refs);
    return refs;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') refs.push(value);
      else collectRefs(value, refs);
    }
  }
  return refs;
}

function resolveRef(ref) {
  return ref
    .replace(/^#\//, '')
    .split('/')
    .reduce((node, key) => node?.[key], openApiSpec);
}

let app;

beforeAll(async () => {
  const { loadApp } = await import('../helpers/api.js');
  app = await loadApp();
});

describe('OpenAPI specification (P9.5)', () => {
  it('documents exactly the routes the API serves', () => {
    const undocumented = [...contractRoutes].filter((route) => !specRoutes.has(route)).sort();
    const stale = [...specRoutes].filter((route) => !contractRoutes.has(route)).sort();

    expect(undocumented).toEqual([]);
    expect(stale).toEqual([]);
    expect(specRoutes.size).toBe(contractRoutes.size);
  });

  it('declares a valid, self-contained OpenAPI 3 document', () => {
    expect(openApiSpec.openapi).toMatch(/^3\.0\./);
    expect(openApiSpec.info.title).toBeTruthy();
    expect(openApiSpec.info.version).toBeTruthy();
    expect(openApiSpec.components.securitySchemes.sessionCookie).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: 'fdc.sid',
    });

    const dangling = [...new Set(collectRefs(openApiSpec))].filter((ref) => !resolveRef(ref));
    expect(dangling).toEqual([]);
  });

  it('gives every operation a tag, summary, unique id, and the CSRF header for writes', () => {
    const operationIds = new Set();

    for (const [path, operations] of Object.entries(openApiSpec.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        expect(operation.tags?.length, `${method} ${path} tags`).toBeGreaterThan(0);
        expect(operation.summary, `${method} ${path} summary`).toBeTruthy();
        expect(operation.operationId, `${method} ${path} operationId`).toBeTruthy();
        expect(operationIds.has(operation.operationId), `duplicate ${operation.operationId}`).toBe(false);
        operationIds.add(operation.operationId);

        const csrf = (operation.parameters ?? []).some(
          (parameter) => parameter.$ref === '#/components/parameters/CsrfToken',
        );
        if (method === 'get') {
          expect(csrf, `${method} ${path} must not require CSRF`).toBe(false);
        } else {
          expect(csrf, `${method} ${path} must require CSRF`).toBe(true);
        }
      }
    }
  });

  it('serves the JSON spec and the Swagger UI without authentication', async () => {
    const spec = await request(app).get('/api/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.headers['content-type']).toMatch(/application\/json/);
    expect(spec.body.openapi).toBe(openApiSpec.openapi);
    expect(Object.keys(spec.body.paths)).toHaveLength(Object.keys(openApiSpec.paths).length);
    expect(spec.body.requestId).toBeUndefined();

    const redirect = await request(app).get('/api/docs');
    expect([200, 301, 302]).toContain(redirect.status);

    const ui = await request(app).get('/api/docs/');
    expect(ui.status).toBe(200);
    expect(ui.headers['content-type']).toMatch(/text\/html/);
    expect(ui.text).toContain('swagger-ui-bundle.js');
    expect(ui.text).toContain('FazalDataConverter API');
    // Helmet's strict CSP would block Swagger UI's inline bootstrap.
    expect(ui.headers['content-security-policy']).toBeUndefined();

    const bundle = await request(app).get('/api/docs/swagger-ui-bundle.js');
    expect(bundle.status).toBe(200);
    expect(bundle.headers['content-type']).toMatch(/javascript/);
  });
});
