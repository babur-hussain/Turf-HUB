import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MESSAGES_DIR = path.resolve(__dirname, '../messages');
const SRC_DIR = path.resolve(__dirname, '../src');

function getKeys(obj, prefix = '') {
  if (!obj || typeof obj !== 'object') return [];
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...getKeys(v, full));
    } else {
      keys.push(full);
    }
  }
  return keys;
}

function getValueAtPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, seg) => {
    if (acc && typeof acc === 'object') {
      return acc[seg];
    }
    return undefined;
  }, obj);
}

function extractPlaceholders(str) {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g);
  return matches ? [...new Set(matches)].sort() : [];
}

function walkTsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'scripts' || entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      results.push(full);
    }
  }
  return results;
}

export function runScoringI18nCheck() {
  const en = JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, 'en.json'), 'utf8'));
  const hi = JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, 'hi.json'), 'utf8'));

  const enKeys = new Set(getKeys(en));
  const hiKeys = new Set(getKeys(hi));
  const errors = [];

  for (const k of enKeys) {
    if (!hiKeys.has(k)) {
      errors.push(`Missing key in hi.json: ${k}`);
    } else {
      const enVal = getValueAtPath(en, k);
      const hiVal = getValueAtPath(hi, k);
      if (typeof enVal === 'string' && typeof hiVal === 'string') {
        const enPh = extractPlaceholders(enVal);
        const hiPh = extractPlaceholders(hiVal);
        if (JSON.stringify(enPh) !== JSON.stringify(hiPh)) {
          errors.push(`Placeholder mismatch for "${k}": en=${enPh.join(',')} vs hi=${hiPh.join(',')}`);
        }
      }
    }
  }

  for (const k of hiKeys) {
    if (!enKeys.has(k)) {
      errors.push(`Extra key in hi.json not in en.json: ${k}`);
    }
  }

  const referencedKeys = new Set();
  const keyRegex = /'(scoring|sports)\.[a-zA-Z0-9_.-]+'/g;
  for (const file of walkTsFiles(SRC_DIR)) {
    const content = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = keyRegex.exec(content)) !== null) {
      referencedKeys.add(m[0].slice(1, -1));
    }
  }

  for (const refKey of referencedKeys) {
    if (!enKeys.has(refKey)) {
      errors.push(`Referenced key missing from en.json: ${refKey}`);
    }
    if (!hiKeys.has(refKey)) {
      errors.push(`Referenced key missing from hi.json: ${refKey}`);
    }
  }

  for (const enKey of enKeys) {
    if (!referencedKeys.has(enKey)) {
      errors.push(`Unused key in en.json (not referenced in src/): ${enKey}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === __filename;

if (isCli) {
  const res = runScoringI18nCheck();
  if (!res.ok) {
    console.error('Scoring engine i18n check failed:');
    for (const err of res.errors) console.error(' -', err);
    process.exit(1);
  }
  console.log('Scoring engine i18n check passed!');
}
