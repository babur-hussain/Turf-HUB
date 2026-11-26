import { test, expect } from '@playwright/test';

test.describe('Player Website Discovery & Navigation Journey', () => {
  test('1. Homepage displays hero search, sport tiles, and value propositions', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle(/TurfHub/);
    await expect(page.locator('h1')).toContainText('Find Your Turf');
    await expect(page.getByText('Explore by Sport')).toBeVisible();
    await expect(page.getByText('How TurfHub Works')).toBeVisible();
    await expect(page.getByText('Zero Hidden Fees')).toBeVisible();
  });

  test('2. Venues catalog page supports search and filter controls', async ({ page }) => {
    await page.goto('/venues');

    await expect(page.locator('h1')).toContainText('Sports Grounds & Turfs');
    await expect(page.getByPlaceholder('Search venue name, area...')).toBeVisible();
    await expect(page.getByText('Near Me')).toBeVisible();
    await expect(page.getByText('Top Rated')).toBeVisible();
  });

  test('3. SEO City and Sport landing pages render breadcrumbs and structured content', async ({ page }) => {
    await page.goto('/turf/bangalore');

    await expect(page.locator('h1')).toContainText('Top Sports Grounds & Turfs in Bangalore');
    await expect(page.getByText('Home')).toBeVisible();
    await expect(page.getByText('Turf in Bangalore')).toBeVisible();

    // City + Sport landing
    await page.goto('/turf/bangalore/football');
    await expect(page.locator('h1')).toContainText('Football Turfs & Grounds in Bangalore');
  });

  test('4. For Owners page transparently discloses flat 2.5% platform fee with worked example', async ({ page }) => {
    await page.goto('/for-owners');

    await expect(page.locator('h1')).toContainText('Maximize Your Turf Bookings');
    await expect(page.getByText('Flat 2.5% Platform Fee')).toBeVisible();
    await expect(page.getByText('How Payouts Work: Real Worked Example')).toBeVisible();
    await expect(page.getByText('Direct Owner Payout')).toBeVisible();
  });

  test('5. Help Center displays searchable FAQs', async ({ page }) => {
    await page.goto('/help');

    await expect(page.locator('h1')).toContainText('Frequently Asked Questions');
    await expect(page.getByText('How do I book a slot on TurfHub?')).toBeVisible();
    await expect(page.getByText('What happens if my 10-minute hold timer expires?')).toBeVisible();
  });

  test('6. Legal pages render DRAFT FOR LEGAL REVIEW banner and noindex meta tag', async ({ page }) => {
    const legalPages = ['/terms', '/privacy', '/refund-policy'];

    for (const route of legalPages) {
      await page.goto(route);
      await expect(page.getByText('DRAFT FOR LEGAL REVIEW')).toBeVisible();
      const robotsMeta = page.locator('meta[name="robots"]');
      await expect(robotsMeta).toHaveAttribute('content', /noindex/);
    }
  });
});
