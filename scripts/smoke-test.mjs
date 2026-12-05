#!/usr/bin/env node
/**
 * Post-deploy smoke test (TRD §13.8).
 *
 * Checks the frontend shell, dependency health (MongoDB + Cloudflare R2) and
 * the public service status endpoint. Exits non-zero on the first failed run so
 * a deploy pipeline stops immediately.
 *
 * Usage:
 *   npm run smoke
 *   npm run smoke -- --frontend https://fazaldataconverter.com --api https://fazaldataconverter.com/api
 *
 * Env fallbacks: SMOKE_FRONTEND_URL, SMOKE_API_URL, SMOKE_TIMEOUT_MS.
 */

const args = process.argv.slice(2);

function argValue(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function trimTrailingSlash(url) {
  return url.replace(/\/+$/, '');
}

const FRONTEND_URL = trimTrailingSlash(
  argValue('--frontend') || process.env.SMOKE_FRONTEND_URL || 'http://localhost:5173'
);
const API_URL = trimTrailingSlash(
  argValue('--api') || process.env.SMOKE_API_URL || 'http://localhost:5000/api'
);
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 15000);

async function get(url) {
  const response = await fetch(url, {
    headers: { Accept: 'text/html,application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return {
    status: response.status,
    contentType: response.headers.get('content-type') || '',
    text: await response.text(),
  };
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} did not return JSON`);
  }
}

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
}

async function checkFrontend() {
  try {
    const { status, contentType, text } = await get(FRONTEND_URL);
    // Dev serves a bare index.html; production serves prerendered HTML. Both
    // must return the app shell, so do not depend on build-time markers here.
    const ok =
      status === 200 &&
      contentType.includes('text/html') &&
      text.includes('<div id="root">');
    record('Frontend shell', ok, `HTTP ${status} ${FRONTEND_URL}`);
  } catch (error) {
    record('Frontend shell', false, error.message);
  }
}

async function checkHealth() {
  let health;
  try {
    const { status, text } = await get(`${API_URL}/health`);
    health = parseJson(text, 'Health endpoint');
    const database = health.checks?.database?.status ?? 'missing';
    const storage = health.checks?.storage?.status ?? 'missing';
    const ok =
      status === 200 &&
      health.status === 'ok' &&
      database !== 'down' &&
      storage !== 'down';
    record('API health (DB + R2)', ok, `HTTP ${status}, database=${database}, storage=${storage}`);
  } catch (error) {
    record('API health (DB + R2)', false, error.message);
  }
  return health;
}

async function checkSystemStatus() {
  try {
    const { status, text } = await get(`${API_URL}/system/status`);
    const body = parseJson(text, 'System status endpoint');
    record('Service status', status === 200 && body.success === true, `HTTP ${status}`);
  } catch (error) {
    record('Service status', false, error.message);
  }
}

async function main() {
  console.log(`Smoke test: frontend=${FRONTEND_URL} api=${API_URL}`);

  await checkFrontend();
  await checkHealth();
  await checkSystemStatus();

  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}  (${result.detail})`);
  }

  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    console.error(`\nSmoke test failed: ${failed.length}/${results.length} checks did not pass.`);
    process.exitCode = 1;
    return;
  }
  console.log(`\nSmoke test passed: ${results.length}/${results.length} checks.`);
}

main().catch((error) => {
  console.error(`Smoke test crashed: ${error.message}`);
  process.exitCode = 1;
});
