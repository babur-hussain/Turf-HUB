import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = '/Users/baburhussain/.gemini/antigravity/brain/a11545bd-6042-4c59-86f1-feeca9fd949f/screenshots';
const LOCAL_DIR = path.resolve(process.cwd(), 'public/screenshots/admin');

if (!fs.existsSync(ARTIFACT_DIR)) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
}
if (!fs.existsSync(LOCAL_DIR)) {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
}

const SCREENS = [
  {
    name: 'tenant_review',
    url: 'http://localhost:3000/admin/tenants/tnt_sample_123',
    title: 'Tenant Review Screen (/admin/tenants/[id])',
  },
  {
    name: 'booking_casefile',
    url: 'http://localhost:3000/admin/bookings/bk_sample_492018',
    title: 'Booking Case File (/admin/bookings/[id])',
  },
  {
    name: 'finance_dashboard',
    url: 'http://localhost:3000/admin/finance',
    title: 'Finance & Reconciliation Dashboard (/admin/finance)',
  },
];

const VIEWPORTS = [
  { name: '1440px', width: 1440, height: 900, isMobile: false },
  { name: '1024px', width: 1024, height: 768, isMobile: false },
];

const THEMES = ['light', 'dark'];

async function run() {
  console.log('Launching Chrome browser...');
  const browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const capturedFiles = [];

  for (const screen of SCREENS) {
    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          colorScheme: theme,
        });

        const page = await context.newPage();

        // Inject mock admin into session storage before navigation
        await page.addInitScript(() => {
          window.sessionStorage.setItem('turfhub_mock_admin', 'true');
          window.localStorage.setItem('theme', theme);
        });

        console.log(`Navigating to ${screen.name} [${vp.name}] (${theme})...`);
        try {
          await page.goto(screen.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (err) {
          console.warn(`Initial goto timeout/warning: ${err.message}, proceeding...`);
        }

        // Wait for admin layout sidebar or header to be rendered
        try {
          await page.waitForSelector('aside, header', { timeout: 15000 });
        } catch (err) {
          console.warn('Selector wait warning:', err.message);
        }

        // Ensure theme class is explicitly applied to documentElement
        await page.evaluate((t) => {
          const root = document.documentElement;
          if (t === 'dark') {
            root.classList.add('dark');
            root.classList.remove('light');
          } else {
            root.classList.add('light');
            root.classList.remove('dark');
          }
        }, theme);

        // Allow layout, micro-animations and fonts to settle
        await page.waitForTimeout(2000);

        const filename = `${screen.name}_${vp.name}_${theme}.png`;
        const localPath = path.join(LOCAL_DIR, filename);
        const artifactPath = path.join(ARTIFACT_DIR, filename);

        await page.screenshot({ path: localPath, fullPage: true });
        fs.copyFileSync(localPath, artifactPath);

        console.log(`Captured: ${filename}`);
        capturedFiles.push({
          screen: screen.title,
          filename,
          localPath,
          artifactPath,
          viewport: vp.name,
          theme,
        });

        await context.close();
      }
    }
  }

  await browser.close();
  console.log('\n--- ALL SCREENSHOTS CAPTURED SUCCESSFULLY ---');
  console.log(JSON.stringify(capturedFiles, null, 2));
}

run().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
