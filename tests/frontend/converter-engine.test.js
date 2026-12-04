import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFrontendFile } from '../helpers/source.js';
import { environmentSchema } from '../../backend/src/core/config/environment.validation.js';
import {
  HARD_MAX_FILE_BYTES,
  getBrowserFallbackEligibility,
  resolveFileSizeLimitBytes,
} from '@/modules/converter/converter.browserFallback.js';

const MB = 1024 * 1024;

function fileOf(name, size) {
  return { name, size };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browser processing eligibility (PRD §6.8 default)', () => {
  it('accepts an eligible .xlsx Normal Data JSON file', () => {
    expect(getBrowserFallbackEligibility(fileOf('data.xlsx', 2 * MB))).toEqual({
      eligible: true,
      reason: null,
    });
  });

  it('rejects non-.xlsx files, other directions and workbook mode', () => {
    expect(getBrowserFallbackEligibility(null).eligible).toBe(false);
    expect(getBrowserFallbackEligibility(fileOf('data.xls', 1024)).eligible).toBe(false);
    expect(
      getBrowserFallbackEligibility(fileOf('data.xlsx', 1024), { direction: 'json-excel' }).eligible,
    ).toBe(false);
    expect(
      getBrowserFallbackEligibility(fileOf('data.xlsx', 1024), { mode: 'workbook' }).eligible,
    ).toBe(false);
  });

  it('enforces the hard 50 MB product cap', () => {
    const result = getBrowserFallbackEligibility(fileOf('big.xlsx', HARD_MAX_FILE_BYTES + 1));
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain('50 MB');
  });

  it('honours a lower admin-configured limit from /api/system/status', () => {
    const result = getBrowserFallbackEligibility(fileOf('data.xlsx', 2 * MB), {
      maxFileBytes: resolveFileSizeLimitBytes(1),
    });
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain('1 MB');
  });

  it('never allows the limit to exceed the 50 MB product maximum', () => {
    expect(resolveFileSizeLimitBytes(120)).toBe(HARD_MAX_FILE_BYTES);
    expect(resolveFileSizeLimitBytes(undefined)).toBe(HARD_MAX_FILE_BYTES);
    expect(resolveFileSizeLimitBytes(0)).toBe(HARD_MAX_FILE_BYTES);
    expect(resolveFileSizeLimitBytes(10)).toBe(10 * MB);
  });

  it('falls back to the server when the browser cannot inflate XLSX data', () => {
    vi.stubGlobal('DecompressionStream', undefined);
    expect(getBrowserFallbackEligibility(fileOf('data.xlsx', 1024)).eligible).toBe(false);
  });
});

describe('server-side 50 MB rule', () => {
  it('refuses a configured cap above 50 MB', () => {
    const result = environmentSchema.safeParse({ MAX_FILE_SIZE_BYTES: 60 * MB });
    expect(result.success).toBe(false);
  });

  it('accepts the 50 MB cap and applies it to uploads', () => {
    const result = environmentSchema.safeParse({ MAX_FILE_SIZE_BYTES: 50 * MB });
    expect(result.success).toBe(true);
    expect(readFrontendFile('../backend/src/modules/storage/upload.service.js')).toContain(
      'fileSize: config.maxFileSizeBytes',
    );
  });
});

describe('converter UI follows the browser-default decision', () => {
  const page = readFrontendFile('src/modules/converter/ConverterPage.jsx');

  it('defaults to the browser engine and labels the server engine optional', () => {
    expect(page).toContain("useState('browser')");
    expect(page).toContain('Browser processing');
    expect(page).toContain('Server processing');
    expect(page).toContain('>Default<');
    expect(page).toContain('>Optional<');
  });

  it('shares the server-configured size cap with the browser engine', () => {
    expect(page).toContain('systemApi.getStatus()');
    expect(page).toContain('resolveFileSizeLimitBytes(maxFileSizeMb)');
    expect(page).toMatch(/maxFileBytes:\s*fileLimitBytes/);
  });

  it('switches to server automatically for ineligible files', () => {
    expect(page).toMatch(/engine !== 'browser' \|\| fallbackEligibility\.eligible/);
    expect(page).toContain('Server processing selected.');
  });

  it('keeps browser execution behind the consent gate', () => {
    expect(page).toContain('<BrowserFallbackConsent');
    const consent = readFrontendFile('src/modules/converter/BrowserFallbackConsent.jsx');
    expect(consent).toContain('Browser-Based Conversion');
    expect(consent).toContain('nothing is uploaded for this conversion');
  });
});
