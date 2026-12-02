import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { REQUIRE_TENANT_KEY, TENANT_ROLES_KEY } from '../decorators/tenant.decorator';
import { TenantRole, UserRole } from '@turfhub/shared';
import { runInTenantContext, TenantContextData } from './tenant-context';

export const TENANT_ID_HEADER = 'x-tenant-id';

@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const requireTenant = this.reflector.getAllAndOverride<boolean>(REQUIRE_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const req = context.switchToHttp().getRequest();
    const user = req.user;

    // If tenant context is not required by route
    if (!requireTenant) {
      // If user is Admin, setup admin context
      if (user?.roles?.includes(UserRole.ADMIN)) {
        const adminCtx: TenantContextData = {
          userId: user.userId,
          isAdmin: true,
          isSystem: false,
        };
        return new Observable(subscriber => {
          runInTenantContext(adminCtx, async () => {
            next.handle().subscribe(subscriber);
          });
        });
      }

      // Default pass-through
      return next.handle();
    }

    // Tenant is required on this route
    if (!user) {
      throw new ForbiddenException({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required for tenant-scoped operations',
      });
    }

    const memberships: Array<{ tenantId: string; role: TenantRole; venueIds?: string[] }> =
      user.memberships || [];
    const headerTenantId = (req.headers[TENANT_ID_HEADER] as string)?.trim();

    let selectedTenantId: string;
    let selectedTenantRole: TenantRole;
    let assignedVenueIds: string[] = [];

    if (memberships.length === 0) {
      // Admins may access with explicit header, but normal users cannot
      if (user.roles.includes(UserRole.ADMIN) && headerTenantId) {
        selectedTenantId = headerTenantId;
        selectedTenantRole = TenantRole.OWNER;
      } else {
        throw new ForbiddenException({
          code: 'NO_TENANT_MEMBERSHIP',
          message: 'You do not have any active tenant memberships',
        });
      }
    } else if (memberships.length === 1) {
      const single = memberships[0]!;
      // If header is provided, validate it matches or user is admin
      if (headerTenantId && headerTenantId !== single.tenantId) {
        if (user.roles.includes(UserRole.ADMIN)) {
          selectedTenantId = headerTenantId;
          selectedTenantRole = TenantRole.OWNER;
        } else {
          throw new ForbiddenException({
            code: 'INVALID_TENANT_ACCESS',
            message: 'Specified X-Tenant-Id does not match your assigned tenant membership',
          });
        }
      } else {
        selectedTenantId = single.tenantId;
        selectedTenantRole = single.role;
        assignedVenueIds = single.venueIds || [];
      }
    } else {
      // Multiple memberships: header is mandatory
      if (!headerTenantId) {
        throw new BadRequestException({
          code: 'TENANT_SELECTION_REQUIRED',
          message:
            'Multiple tenant memberships exist. Please provide X-Tenant-Id header to select a tenant.',
        });
      }

      const match = memberships.find(m => m.tenantId === headerTenantId);
      if (!match) {
        if (user.roles.includes(UserRole.ADMIN)) {
          selectedTenantId = headerTenantId;
          selectedTenantRole = TenantRole.OWNER;
        } else {
          throw new ForbiddenException({
            code: 'INVALID_TENANT_ACCESS',
            message: 'You do not have membership in the specified tenant',
          });
        }
      } else {
        selectedTenantId = match.tenantId;
        selectedTenantRole = match.role;
        assignedVenueIds = match.venueIds || [];
      }
    }

    // Check @TenantRoles if specified
    const allowedTenantRoles = this.reflector.getAllAndOverride<TenantRole[]>(TENANT_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (allowedTenantRoles && allowedTenantRoles.length > 0) {
      const hasTenantRole = allowedTenantRoles.includes(selectedTenantRole);
      if (!hasTenantRole && !user.roles.includes(UserRole.ADMIN)) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_TENANT_ROLE',
          message: `Action requires one of the following tenant roles: [${allowedTenantRoles.join(', ')}]`,
        });
      }
    }

    const tenantContextData: TenantContextData = {
      tenantId: selectedTenantId,
      userId: user.userId,
      role: selectedTenantRole,
      assignedVenueIds,
      isAdmin: user.roles.includes(UserRole.ADMIN),
      isSystem: false,
    };

    return new Observable(subscriber => {
      runInTenantContext(tenantContextData, async () => {
        next.handle().subscribe(subscriber);
      });
    });
  }
}
