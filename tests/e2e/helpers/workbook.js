import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const backendRequire = createRequire(path.join(ROOT, 'backend', 'package.json'));

/**
 * Writes a small XLSX into the Playwright test output directory and returns
 * its path for `setInputFiles`. ExcelJS lives in the backend workspace, so it
 * is resolved through the backend package (same pattern as tests/vitest.config.js).
 */
export async function writeWorkbook(testInfo) {
  const ExcelJS = backendRequire('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Sheet1');
  sheet.addRow(['Name', 'Amount', 'Active']);
  sheet.addRow(['Alpha', 1250, true]);
  sheet.addRow(['Beta', 87.5, false]);

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const filePath = testInfo.outputPath('e2e-input.xlsx');
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
  return filePath;
}
