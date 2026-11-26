import { test, expect } from '@playwright/test';

test.describe('Navigation and Layout Integrity', () => {
  test('displays public header with logo and navigation links', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('text=TurfHub')).toBeVisible();
    await expect(page.locator('text=Find Grounds')).toBeVisible();
    await expect(page.locator('text=List Your Turf')).toBeVisible();
  });

  test('navigates from home to venues discovery page', async ({ page }) => {
    await page.goto('/');
    await page.click('text=Browse Grounds');

    await expect(page).toHaveURL('/venues');
    await expect(page.locator('h1')).toContainText('Find Sports Grounds');
  });

  test('renders 404 page for non-existent route with return button', async ({ page }) => {
    await page.goto('/non-existent-ground-route-12345');

    await expect(page.locator('text=404')).toBeVisible();
    await expect(page.locator('text=Page Not Found')).toBeVisible();
    await expect(page.locator('text=Back to Home')).toBeVisible();
  });
});
