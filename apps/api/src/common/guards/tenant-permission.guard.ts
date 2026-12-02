import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, TenantPermission, TenantRole, UserRole } from '@turfhub/shared';
import { TENANT_PERMISSION_KEY } from '../decorators/permission.decorator';
import { getTenantContext } from '../tenant/tenant-context';
import { TENANT_ID_HEADER } from '../tenant/tenant-context.interceptor';

@Injectable()
export class TenantPermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<TenantPermission | undefined>(
      TENANT_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const user = req.user;
    if (user?.roles?.includes(UserRole.ADMIN)) {
      return true;
    }

    // Check ALS TenantContext first (if already initialized), otherwise inspect request memberships directly
    // since NestJS executes Guards prior to Interceptors.
    let role: TenantRole | undefined = getTenantContext()?.role as TenantRole | undefined;

    if (!role && user) {
      const memberships: Array<{ tenantId: string; role: TenantRole }> = user.memberships || [];
      const headerTenantId = (req.headers?.[TENANT_ID_HEADER] as string | undefined)?.trim();

      if (
        memberships.length === 1 &&
        (!headerTenantId || headerTenantId === memberships[0]!.tenantId)
      ) {
        role = memberships[0]!.role;
      } else if (memberships.length > 1) {
        if (!headerTenantId) {
          throw new BadRequestException({
            code: 'TENANT_SELECTION_REQUIRED',
            message: 'Multiple tenant memberships exist. Please provide X-Tenant-Id header.',
          });
        }
        role = memberships.find(m => m.tenantId === headerTenantId)?.role;
      }
    }

    if (!role) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_TENANT_PERMISSIONS',
        message: `Missing permission '${required}'`,
      });
    }

    if (!hasPermission(role, required)) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_TENANT_PERMISSIONS',
        message: `Role '${role}' lacks required permission '${required}'`,
      });
    }

    return true;
  }
}
