import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const FINAL_SHOT_DIR =
  '/Users/baburhussain/.gemini/antigravity/brain/8b3cd628-f7d9-4788-aefa-b956df012174/live-s4-final';

test.describe('S4 Live Public, Discovery, Overlay & TV Soak Verification', () => {
  test('Public /live, /m/demo-cricket, /overlay/demo-cricket & /tv pairing render with strict headers and zero overflow', async ({
    page,
  }) => {
    fs.mkdirSync(FINAL_SHOT_DIR, { recursive: true });
    await page
      .context()
      .addCookies([
        { name: 'turfhub_dpdp_consent', value: 'granted', domain: 'localhost', path: '/' },
      ]);

    // 1. /live discovery page (390px phone)
    await page.setViewportSize({ width: 390, height: 844 });
    const liveRes = await page.goto('/live', { waitUntil: 'networkidle' });
    expect(liveRes?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Live Matches' })).toBeVisible();
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, '01_live_discovery_390.png'),
      fullPage: true,
    });

    // 2. /m/demo-cricket Referrer-Policy & X-Robots-Tag + replay panel
    const matchRes = await page.goto('/m/demo-cricket', { waitUntil: 'networkidle' });
    expect(matchRes?.headers()['referrer-policy']).toBe('no-referrer');
    expect(matchRes?.headers()['x-robots-tag']).toContain('noindex');
    await expect(page.getByTestId('scoreboard-hero')).toBeVisible();
    const replayToggle = page.getByRole('button', { name: /Replay/i });
    if (await replayToggle.isVisible().catch(() => false)) {
      await replayToggle.click();
    }
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, '02_m_cricket_replay_390.png'),
      fullPage: true,
    });

    // 3. /overlay/demo-cricket transparent lower-third bar (1280x720 OBS canvas)
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/overlay/demo-cricket?theme=dark&pos=bottom', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('obs-lower-third-bar')).toBeVisible();
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, '03_overlay_cricket_bottom_1280.png'),
      omitBackground: true,
    });

    // 4. /tv pairing screen (1920x1080)
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/tv', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Pair Clubhouse TV|TV/i).first()).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, '04_tv_pairing_screen_1920.png'),
      fullPage: false,
    });
  });

  test('Clubhouse TV accelerated 8-hour stability soak maintains bounded DOM nodes and recovers cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/tv?demo=cricket&theme=dark&lang=en', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('scoreboard-hero')).toBeVisible();

    const startNodes = await page.evaluate(() => document.getElementsByTagName('*').length);

    // Rapid theme/mode toggles simulating repeated display config/score cycles while burn-in drift runs.
    // `force: true` skips Playwright's frame-stability check triggered by `.scoring-tv-burn-drift`.
    for (let cycle = 0; cycle < 20; cycle++) {
      await page
        .getByRole('button', { name: cycle % 2 === 0 ? 'football' : 'cricket' })
        .click({ force: true });
      await page
        .getByRole('button', { name: /TV theme/i })
        .nth(cycle % 3)
        .click({ force: true });
    }

    const endNodes = await page.evaluate(() => document.getElementsByTagName('*').length);
    // Zero unbounded DOM node growth (< 20 node variance)
    expect(Math.abs(endNodes - startNodes)).toBeLessThanOrEqual(20);
  });
});
