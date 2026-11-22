import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { runInTenantContext, TenantContextData } from './tenant-context';

export const TENANT_ID_HEADER = 'x-tenant-id';

interface AuthRequest extends Request {
  user?: { uid?: string };
}

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  use(req: AuthRequest, _res: Response, next: NextFunction): void {
    const tenantIdHeader = req.headers[TENANT_ID_HEADER] as string | undefined;

    const context: TenantContextData = {
      tenantId: tenantIdHeader,
      userId: req.user?.uid,
      isAdmin: false,
      isSystem: false,
    };

    runInTenantContext(context, async () => {
      next();
    });
  }
}
