import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SHOT_DIR =
  '/Users/baburhussain/.gemini/antigravity/brain/8b3cd628-f7d9-4788-aefa-b956df012174/profile-design-gate/share-cards';

interface CardCase {
  file: string;
  url: string;
  viewport: { width: number; height: number };
  testId: string;
}

const CASES: CardCase[] = [
  {
    file: 'd1_perf_square_light_en.png',
    url: '/dev/profile-gate?kind=performance&format=square&theme=light&lang=en',
    viewport: { width: 1080, height: 1080 },
    testId: 'share-card-performance-square-light-en',
  },
  {
    file: 'd2_perf_square_dark_hi.png',
    url: '/dev/profile-gate?kind=performance&format=square&theme=dark&lang=hi',
    viewport: { width: 1080, height: 1080 },
    testId: 'share-card-performance-square-dark-hi',
  },
  {
    file: 'd3_perf_story_dark_en.png',
    url: '/dev/profile-gate?kind=performance&format=story&theme=dark&lang=en',
    viewport: { width: 1080, height: 1920 },
    testId: 'share-card-performance-story-dark-en',
  },
  {
    file: 'd4_result_square_light_en.png',
    url: '/dev/profile-gate?kind=result&format=square&theme=light&lang=en',
    viewport: { width: 1080, height: 1080 },
    testId: 'share-card-result-square-light-en',
  },
  {
    file: 'd5_result_story_light_hi.png',
    url: '/dev/profile-gate?kind=result&format=story&theme=light&lang=hi',
    viewport: { width: 1080, height: 1920 },
    testId: 'share-card-result-story-light-hi',
  },
];

test('S5 Design Gate renders 1080x1080 & 1080x1920 share cards with WCAG AA contrast and zero overflow', async ({
  page,
}) => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page
    .context()
    .addCookies([
      { name: 'turfhub_dpdp_consent', value: 'granted', domain: 'localhost', path: '/' },
    ]);

  for (const c of CASES) {
    await page.setViewportSize(c.viewport);
    await page.goto(c.url, { waitUntil: 'networkidle' });
    await expect(page.getByTestId(c.testId)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow, `Overflow on ${c.file}`).toBe(false);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .disableRules(['region', 'page-has-heading-one', 'landmark-one-main'])
      .analyze();
    expect(
      axeResults.violations.filter(v => v.impact === 'critical' || v.impact === 'serious'),
      `WCAG severe violations on ${c.file}`,
    ).toEqual([]);

    await page.screenshot({ path: path.join(SHOT_DIR, c.file), fullPage: false });
  }
});
