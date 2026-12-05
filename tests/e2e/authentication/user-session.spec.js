import { test, expect } from '@playwright/test';

test('registered user signs in with the dev mock Google flow and keeps the session', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();

  // Default post-sign-in destination for a registered user.
  await expect(page).toHaveURL(/\/converter$/);

  // Guarded route: the AuthGuard session check must pass.
  await page.goto('/history');
  await expect(
    page.getByRole('heading', { name: 'Conversion History & File Management' }),
  ).toBeVisible();

  // The server session cookie (not just sessionStorage) must survive a reload.
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Conversion History & File Management' }),
  ).toBeVisible();
});
