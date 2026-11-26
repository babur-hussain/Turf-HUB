import { Injectable, NestMiddleware, BadRequestException } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

/**
 * Recursively scans object keys for NoSQL injection operators ($) or dot-notation (.)
 */
export function checkNoSqlKeys(obj: unknown, path = ''): void {
  if (!obj || typeof obj !== 'object') {
    return;
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      checkNoSqlKeys(obj[i], `${path}[${i}]`);
    }
    return;
  }

  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (key.startsWith('$') || key.includes('.') || (key.includes('[') && key.includes('$'))) {
      throw new BadRequestException({
        code: 'INVALID_INPUT_KEY',
        message: `Prohibited character in key "${key}" (starts with "$" or contains "."): potential NoSQL injection`,
      });
    }
    checkNoSqlKeys((obj as Record<string, unknown>)[key], path ? `${path}.${key}` : key);
  }
}

@Injectable()
export class NoSqlSanitizerMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    if (req.body) {
      checkNoSqlKeys(req.body);
    }
    if (req.query) {
      checkNoSqlKeys(req.query);
    }
    if (req.params) {
      checkNoSqlKeys(req.params);
    }
    next();
  }
}
