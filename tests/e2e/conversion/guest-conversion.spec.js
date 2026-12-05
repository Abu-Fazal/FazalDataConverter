import { test, expect } from '@playwright/test';
import { writeWorkbook } from '../helpers/workbook.js';

test('guest converts an XLSX to Normal Data JSON in the browser after consent', async ({ page }, testInfo) => {
  const filePath = await writeWorkbook(testInfo);

  await page.goto('/converter');
  await expect(page.getByRole('heading', { name: /Convert files in.*three clear steps/i })).toBeVisible();

  await page.getByLabel('Choose a spreadsheet file').setInputFiles(filePath);
  await expect(page.getByText('e2e-input.xlsx')).toBeVisible();
  await expect(page.getByText('Local copy')).toBeVisible();

  // Browser processing is the default engine for an eligible .xlsx.
  await page.getByRole('button', { name: 'Run Browser Conversion' }).click();

  // PRD §9.1 first-conversion privacy/terms consent.
  const policyDialog = page.getByRole('dialog').filter({ hasText: 'Privacy & Terms Consent' });
  await expect(policyDialog).toBeVisible();
  await policyDialog.getByRole('button', { name: 'Accept & Continue' }).click();

  // Explicit consent for the offline client-side pipeline.
  const fallbackDialog = page.getByRole('dialog').filter({ hasText: 'Browser-Based Conversion' });
  await expect(fallbackDialog).toBeVisible();
  await fallbackDialog.getByRole('checkbox').check();
  await fallbackDialog.getByRole('button', { name: 'Grant Consent & Process' }).click();

  const output = page.locator('#converter-output');
  await expect(output).toBeVisible({ timeout: 20_000 });
  await expect(output.getByRole('heading', { name: 'Converted Output Review' })).toBeVisible();
  await expect(output.getByText('e2e-input-normal.json')).toBeVisible();
  await expect(output.getByText(/Integrity/)).toBeVisible();
  await expect(output.locator('pre')).toContainText('"Name"');
});
