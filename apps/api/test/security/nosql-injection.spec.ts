import { describe, it, expect, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import {
  NoSqlSanitizerMiddleware,
  checkNoSqlKeys,
} from '../../src/common/middleware/nosql-sanitizer.middleware';
import { escapeRegex } from '../../src/common/utils/regex.util';

describe('Security: NoSQL Injection Sanitization & Regex Escaping', () => {
  it('1. Rejects keys starting with $ in nested request bodies', () => {
    const maliciousBody = {
      filter: {
        $gt: 0,
      },
    };

    expect(() => checkNoSqlKeys(maliciousBody)).toThrow(BadRequestException);
  });

  it('2. Rejects $where and $ne operator injection keys', () => {
    const maliciousWhere = {
      $where: 'sleep(5000)',
    };
    const maliciousNe = {
      password: {
        $ne: null,
      },
    };

    expect(() => checkNoSqlKeys(maliciousWhere)).toThrow(BadRequestException);
    expect(() => checkNoSqlKeys(maliciousNe)).toThrow(BadRequestException);
  });

  it('3. Rejects keys containing dot notation to prevent schema field tampering', () => {
    const maliciousDotKey = {
      'metadata.isAdmin': true,
    };

    expect(() => checkNoSqlKeys(maliciousDotKey)).toThrow(BadRequestException);
  });

  it('4. Middleware intercepts requests and blocks malicious query params or params', () => {
    const middleware = new NoSqlSanitizerMiddleware();
    const req: any = {
      body: { name: 'Valid Venue' },
      query: { 'price[$gt]': '1000' },
      params: {},
    };
    const res: any = {};
    const next = vi.fn();

    expect(() => middleware.use(req, res, next)).toThrow(BadRequestException);
    expect(next).not.toHaveBeenCalled();
  });

  it('5. Allows clean, legitimate inputs through without error', () => {
    const middleware = new NoSqlSanitizerMiddleware();
    const req: any = {
      body: {
        name: 'Turf Arena',
        sports: ['CRICKET', 'FOOTBALL'],
        nested: {
          amenities: ['PARKING', 'SHOWERS'],
        },
      },
      query: { city: 'Bengaluru', page: '1', limit: '20' },
      params: { id: '657f1f77bcf86cd799439011' },
    };
    const res: any = {};
    const next = vi.fn();

    expect(() => middleware.use(req, res, next)).not.toThrow();
    expect(next).toHaveBeenCalled();
  });

  it('6. Escapes special regex characters in search queries', () => {
    const maliciousSearch = '.*+?^${}()|[]\\';
    const escaped = escapeRegex(maliciousSearch);

    expect(escaped).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\');

    // Confirm that the escaped string is treated as literal characters by RegExp
    const re = new RegExp(escaped);
    expect(re.test('.*+?^${}()|[]\\')).toBe(true);
    expect(re.test('any other string')).toBe(false);
  });
});
