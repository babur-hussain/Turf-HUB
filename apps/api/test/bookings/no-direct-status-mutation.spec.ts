import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('No Direct Booking Status Mutation Scanner Test', () => {
  const srcDir = path.resolve(__dirname, '../../src');

  function findTsFiles(dir: string): string[] {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    let files: string[] = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files = files.concat(findTsFiles(fullPath));
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        files.push(fullPath);
      }
    }
    return files;
  }

  it('ensures no file outside BookingStateMachine directly mutates booking.status', () => {
    const tsFiles = findTsFiles(srcDir);
    const violations: { file: string; line: number; text: string }[] = [];

    // Exempted files: the state machine itself, booking schema definition, and seed
    const exemptFiles = ['booking-state-machine.service.ts', 'booking.schema.ts', 'seed.ts'];

    const regex = /\b(?:\w+\.)?status\s*=\s*BookingStatus\./;

    for (const file of tsFiles) {
      const basename = path.basename(file);
      if (exemptFiles.includes(basename)) {
        continue;
      }

      const content = fs.readFileSync(file, 'utf-8');
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        if (
          regex.test(line) &&
          !line.trim().startsWith('//') &&
          !line.trim().startsWith('*') &&
          !line.trim().startsWith('filter.')
        ) {
          violations.push({
            file: path.relative(srcDir, file),
            line: i + 1,
            text: line.trim(),
          });
        }
      }
    }

    expect(
      violations,
      `Found direct booking.status mutations outside BookingStateMachine:\n${JSON.stringify(violations, null, 2)}`,
    ).toEqual([]);
  });
});
