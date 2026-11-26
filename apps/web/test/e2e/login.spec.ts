import { test, expect } from '@playwright/test';

test.describe('Authentication Screen Workflows', () => {
  test('loads login page with phone input and Google sign in', async ({ page }) => {
    await page.goto('/login');

    await expect(page.locator('text=Sign In or Create Account')).toBeVisible();
    await expect(page.locator('input[type="tel"]')).toBeVisible();
    await expect(page.locator('button:has-text("Google")')).toBeVisible();
  });

  test('validates incomplete phone number and disables submission', async ({ page }) => {
    await page.goto('/login');

    const phoneInput = page.locator('input[type="tel"]');
    await phoneInput.fill('98765'); // only 5 digits

    const continueBtn = page.locator('button[type="submit"]');
    await expect(continueBtn).toBeDisabled();
  });

  test('preserves next safe redirect parameter', async ({ page }) => {
    await page.goto('/login?next=/me/bookings');

    await expect(page).toHaveURL(/next=%2Fme%2Fbookings/);
  });
});
