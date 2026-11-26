import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Player Privacy & Non-negotiable Rule 2: Zero Financial Fee Leakage', () => {
  it('asserts that player-facing code never renders platform fees, gateway fees or commission', () => {
    const webSrcDir = path.join(__dirname, '../..');
    const checkedDirs = [
      path.join(webSrcDir, 'src/app/(public)/venues'),
      path.join(webSrcDir, 'src/app/(public)/checkout'),
      path.join(webSrcDir, 'src/app/me/bookings'),
      path.join(webSrcDir, 'src/components/venue'),
      path.join(webSrcDir, 'src/components/checkout'),
    ];

    const leakPatterns = [
      /platformFee/i,
      /platform_fee/i,
      /gatewayFee/i,
      /gateway_fee/i,
      /commissionBps/i,
      /ownerAmount/i,
      /owner_amount/i,
    ];

    const violations: string[] = [];

    function scanFiles(dir: string) {
      if (!fs.existsSync(dir)) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanFiles(fullPath);
        } else if (entry.isFile() && (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts'))) {
          // Skip test files
          if (entry.name.includes('.spec.') || entry.name.includes('.test.')) continue;

          const content = fs.readFileSync(fullPath, 'utf-8');
          for (const pattern of leakPatterns) {
            if (pattern.test(content)) {
              violations.push(`${path.relative(webSrcDir, fullPath)} matches ${pattern.toString()}`);
            }
          }
        }
      }
    }

    for (const dir of checkedDirs) {
      scanFiles(dir);
    }

    expect(violations).toEqual([]);
  });
});
