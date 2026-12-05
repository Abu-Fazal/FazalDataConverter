import { test, expect } from '@playwright/test';

test('admin signs in through the admin tab and reaches the governance console', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Admin Login' }).click();

  await page.getByLabel('Admin Email').fill('admin@fazaldataconverter.com');
  await page.getByLabel('Password', { exact: true }).fill('e2e-admin-password');
  await page.getByRole('button', { name: 'Sign in as Admin' }).click();

  await expect(page).toHaveURL(/\/admin$/);

  const navigation = page.getByRole('navigation', { name: 'Admin console navigation' });
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'Overview' })).toBeVisible();

  // A guarded child route stays inside the console.
  await navigation.getByRole('link', { name: 'User Management' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
});
