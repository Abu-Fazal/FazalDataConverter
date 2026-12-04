import { spawn } from 'node:child_process';
import path from 'node:path';
import { BACKEND } from '../helpers/paths.js';

const REQUIRED_KEYS = [
  'MONGODB_URI',
  'SESSION_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_CALLBACK_URL',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD_HASH',
  'R2_ACCOUNT_ID',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_BUCKET_NAME',
  'R2_PUBLIC_DOMAIN',
];

function bootWith(env, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['src/server.js'], {
      cwd: BACKEND,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Server process did not exit within ${timeoutMs} ms.\n${output}`));
    }, timeoutMs);

    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

describe('production boot guard', () => {
  it('refuses to start when required secrets are missing', async () => {
    const emptyProduction = { NODE_ENV: 'production', PORT: '5399' };
    for (const key of REQUIRED_KEYS) emptyProduction[key] = '';
    emptyProduction.TEMP_STORAGE_PATH = path.join(BACKEND, 'storage', 'temp');

    const { code, output } = await bootWith(emptyProduction);

    expect(code).not.toBe(0);
    expect(output).toContain('Refusing to start');
    expect(output).toContain('MONGODB_URI');
    expect(output).toContain('SESSION_SECRET');
    expect(output).not.toContain('Test server listening');
  }, 20000);
});
