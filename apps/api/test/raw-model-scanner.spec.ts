import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Architectural Guard: Raw Model Usage Scanner Test', () => {
  const targetDirs = [
    path.resolve(__dirname, '../src/modules/venues/controllers'),
    path.resolve(__dirname, '../src/modules/venues/services'),
    path.resolve(__dirname, '../src/modules/pricing/controllers'),
    path.resolve(__dirname, '../src/modules/pricing/services'),
    path.resolve(__dirname, '../src/modules/scoring/controllers'),
    path.resolve(__dirname, '../src/modules/scoring/services'),
  ];

  // Raw model calls that bypass repository on tenant-owned collections
  const rawModelCallRegexes = [
    /\b(venueModel|groundModel|pricingRuleModel|slotModel|venueBlockModel|matchModel|matchEventModel|matchEventVoidModel|matchSnapshotModel)\.(find|findOne|create|updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate)\b/,
  ];

  function getFiles(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files = files.concat(getFiles(fullPath));
      } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
        files.push(fullPath);
      }
    }
    return files;
  }

  it('proves that owner controllers and services never invoke raw model operations directly on tenant-owned collections', () => {
    const violations: Array<{ file: string; line: number; match: string }> = [];

    for (const dir of targetDirs) {
      const files = getFiles(dir);
      for (const file of files) {
        // Public venue service and background slot jobs service have special cross-tenant read privileges
        if (
          file.includes('public-venue.service.ts') ||
          file.includes('slot-jobs.service.ts') ||
          file.includes('pricing-coverage.service.ts')
        ) {
          continue;
        }

        const lines = fs.readFileSync(file, 'utf-8').split('\n');
        lines.forEach((line, index) => {
          for (const regex of rawModelCallRegexes) {
            if (regex.test(line)) {
              violations.push({
                file: path.relative(path.resolve(__dirname, '..'), file),
                line: index + 1,
                match: line.trim(),
              });
            }
          }
        });
      }
    }

    if (violations.length > 0) {
      console.error('Found raw model violations in tenant controllers/services:', violations);
    }

    expect(violations).toHaveLength(0);
  });
});
