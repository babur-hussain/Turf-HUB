import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ARTIFACT_DIR =
  '/Users/baburhussain/.gemini/antigravity/brain/8b3cd628-f7d9-4788-aefa-b956df012174/live-design-gate';

interface GateCase {
  name: string;
  url: string;
  viewport: { width: number; height: number };
  fullPage: boolean;
}

const CASES: GateCase[] = [
  {
    name: '01_m_cricket_390_light_en',
    url: '/m/demo-cricket?lang=en&theme=light',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '02_m_cricket_390_dark_en',
    url: '/m/demo-cricket?lang=en&theme=dark',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '03_m_cricket_390_hc_hi',
    url: '/m/demo-cricket?lang=hi&theme=high-contrast',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '04_m_football_390_light_en',
    url: '/m/demo-football?lang=en&theme=light',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '05_m_football_390_dark_hi',
    url: '/m/demo-football?lang=hi&theme=dark',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '06_m_football_390_hc_en',
    url: '/m/demo-football?lang=en&theme=high-contrast',
    viewport: { width: 390, height: 844 },
    fullPage: true,
  },
  {
    name: '07_tv_cricket_1080p_dark_en',
    url: '/tv?demo=cricket&theme=dark&lang=en',
    viewport: { width: 1920, height: 1080 },
    fullPage: false,
  },
  {
    name: '08_tv_cricket_4k_dark_en',
    url: '/tv?demo=cricket&theme=dark&lang=en',
    viewport: { width: 3840, height: 2160 },
    fullPage: false,
  },
  {
    name: '09_tv_cricket_1080p_light_hi',
    url: '/tv?demo=cricket&theme=light&lang=hi',
    viewport: { width: 1920, height: 1080 },
    fullPage: false,
  },
  {
    name: '10_tv_football_1080p_hc_hi',
    url: '/tv?demo=football&theme=high-contrast&lang=hi',
    viewport: { width: 1920, height: 1080 },
    fullPage: false,
  },
  {
    name: '11_tv_idle_1080p_dark_en',
    url: '/tv?demo=idle&theme=dark&lang=en',
    viewport: { width: 1920, height: 1080 },
    fullPage: false,
  },
  {
    name: '12_tv_idle_1080p_dark_hi',
    url: '/tv?demo=idle&theme=dark&lang=hi',
    viewport: { width: 1920, height: 1080 },
    fullPage: false,
  },
];

test.describe('S4 Live Display Design Gate', () => {
  test('captures all phone & TV screenshots with zero overflow and WCAG 2.1 AA contrast', async ({
    page,
  }) => {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    await page.context().addCookies([
      {
        name: 'turfhub_dpdp_consent',
        value: 'granted',
        domain: 'localhost',
        path: '/',
      },
    ]);

    for (const c of CASES) {
      await page.setViewportSize(c.viewport);
      await page.goto(c.url, { waitUntil: 'networkidle' });
      await expect(page.locator('[data-scoring-console]')).toBeVisible();
      // Give QR code generation and fonts a brief beat to settle
      await page.waitForTimeout(300);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow detected on ${c.name}`).toBe(false);

      const axe = await new AxeBuilder({ page })
        .include('[data-scoring-console]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const severe = axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
      expect(severe, `Axe WCAG violations on ${c.name}: ${JSON.stringify(severe)}`).toEqual([]);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `${c.name}.png`),
        fullPage: c.fullPage,
      });
    }
  });
});
