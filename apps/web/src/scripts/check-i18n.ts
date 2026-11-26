import fs from 'fs';
import path from 'path';

interface JsonObj {
  [key: string]: string | JsonObj;
}

function getKeys(obj: JsonObj, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null) {
      const nested = getKeys(value as JsonObj, fullKey);
      for (const [k, v] of nested.entries()) {
        result.set(k, v);
      }
    } else {
      result.set(fullKey, String(value));
    }
  }
  return result;
}

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{([a-zA-Z0-9_]+)\}/g);
  return matches ? matches.map((m) => m.replace(/[{}]/g, '')).sort() : [];
}

function validateI18n() {
  const messagesDir = path.resolve(__dirname, '../messages');
  const enPath = path.join(messagesDir, 'en.json');
  const hiPath = path.join(messagesDir, 'hi.json');

  if (!fs.existsSync(enPath) || !fs.existsSync(hiPath)) {
    console.error('Missing en.json or hi.json in src/messages');
    process.exit(1);
  }

  const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const hi = JSON.parse(fs.readFileSync(hiPath, 'utf8'));

  const enKeys = getKeys(en);
  const hiKeys = getKeys(hi);

  let hasErrors = false;

  // Check missing keys in Hindi
  for (const key of enKeys.keys()) {
    if (!hiKeys.has(key)) {
      console.error(`Missing translation in hi.json for key: "${key}"`);
      hasErrors = true;
    }
  }

  // Check extra keys in Hindi
  for (const key of hiKeys.keys()) {
    if (!enKeys.has(key)) {
      console.error(`Extra key in hi.json not present in en.json: "${key}"`);
      hasErrors = true;
    }
  }

  // Check placeholder parity
  for (const [key, enValue] of enKeys.entries()) {
    const hiValue = hiKeys.get(key);
    if (hiValue) {
      const enPlaceholders = extractPlaceholders(enValue);
      const hiPlaceholders = extractPlaceholders(hiValue);

      if (enPlaceholders.join(',') !== hiPlaceholders.join(',')) {
        console.error(
          `Placeholder mismatch for key "${key}":\n  en: [${enPlaceholders.join(', ')}]\n  hi: [${hiPlaceholders.join(', ')}]`
        );
        hasErrors = true;
      }
    }
  }

  if (hasErrors) {
    console.error('i18n validation failed.');
    process.exit(1);
  } else {
    console.log(`i18n validation successful: ${enKeys.size} keys verified with 100% parity across English and Hindi.`);
  }
}

validateI18n();
