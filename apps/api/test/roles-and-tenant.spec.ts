import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantContextInterceptor, TENANT_ID_HEADER } from '../src/common/tenant/tenant-context.interceptor';
import { getTenantContext } from '../src/common/tenant/tenant-context';
import { UserRole, TenantRole } from '@turfhub/shared';

describe('RolesGuard & TenantContextInterceptor', () => {
  let reflector: Reflector;
  let rolesGuard: RolesGuard;
  let tenantInterceptor: TenantContextInterceptor;

  beforeEach(() => {
    reflector = new Reflector();
    rolesGuard = new RolesGuard(reflector);
    tenantInterceptor = new TenantContextInterceptor(reflector);
  });

  describe('RolesGuard', () => {
    function createRolesContext(userRoles: UserRole[]) {
      return {
        switchToHttp: () => ({
          getRequest: () => ({
            user: { roles: userRoles },
          }),
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;
    }

    it('blocks PLAYER from accessing ADMIN or OWNER routes', () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.ADMIN, UserRole.OWNER]);
      const ctx = createRolesContext([UserRole.PLAYER]);

      expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('allows ADMIN to access ADMIN routes', () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([UserRole.ADMIN]);
      const ctx = createRolesContext([UserRole.PLAYER, UserRole.ADMIN]);

      expect(rolesGuard.canActivate(ctx)).toBe(true);
    });
  });

  describe('TenantContextInterceptor', () => {
    function createInterceptorContext(
      user: any,
      headers: Record<string, string> = {},
      requireTenant = true,
      allowedRoles?: TenantRole[],
    ) {
      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: any) => {
        if (key === 'requireTenant') return requireTenant;
        if (key === 'tenantRoles') return allowedRoles;
        return undefined;
      });

      const req: any = {
        user,
        headers,
      };

      const ctx: any = {
        switchToHttp: () => ({
          getRequest: () => req,
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      };

      let observedContext: any = null;
      const next: any = {
        handle: () => {
          observedContext = getTenantContext();
          return of({ success: true, observedContext });
        },
      };

      return { ctx, next, getObservedContext: () => observedContext };
    }

    it('throws 403 NO_TENANT_MEMBERSHIP when user has no tenant memberships', async () => {
      const user = { userId: 'u1', roles: [UserRole.PLAYER], memberships: [] };
      const { ctx, next } = createInterceptorContext(user);

      expect(() => tenantInterceptor.intercept(ctx, next)).toThrow(ForbiddenException);
    });

    it('auto-selects tenant when user has exactly 1 membership', async () => {
      const tenantIdA = '6738914b301a2f0001000001';
      const user = {
        userId: 'u2',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantIdA, role: TenantRole.OWNER }],
      };
      const { ctx, next } = createInterceptorContext(user);

      const observable = tenantInterceptor.intercept(ctx, next);
      const res = await lastValueFrom(observable);

      expect(res.observedContext).toBeDefined();
      expect(res.observedContext.tenantId).toBe(tenantIdA);
      expect(res.observedContext.role).toBe(TenantRole.OWNER);
    });

    it('rejects cross-tenant spoofing when single-tenant user provides another tenant ID in header', async () => {
      const tenantIdA = '6738914b301a2f0001000001';
      const tenantIdB = '6738914b301a2f0001000002';
      const user = {
        userId: 'u2',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantIdA, role: TenantRole.OWNER }],
      };
      const { ctx, next } = createInterceptorContext(user, { [TENANT_ID_HEADER]: tenantIdB });

      expect(() => tenantInterceptor.intercept(ctx, next)).toThrow(ForbiddenException);
    });

    it('requires X-Tenant-Id header when user has multiple memberships', async () => {
      const user = {
        userId: 'u3',
        roles: [UserRole.OWNER],
        memberships: [
          { tenantId: '6738914b301a2f0001000001', role: TenantRole.OWNER },
          { tenantId: '6738914b301a2f0001000002', role: TenantRole.MANAGER },
        ],
      };
      const { ctx, next } = createInterceptorContext(user, {});

      expect(() => tenantInterceptor.intercept(ctx, next)).toThrow(BadRequestException);
    });

    it('allows selection among valid memberships with X-Tenant-Id header', async () => {
      const tenantIdB = '6738914b301a2f0001000002';
      const user = {
        userId: 'u3',
        roles: [UserRole.OWNER],
        memberships: [
          { tenantId: '6738914b301a2f0001000001', role: TenantRole.OWNER },
          { tenantId: tenantIdB, role: TenantRole.MANAGER },
        ],
      };
      const { ctx, next } = createInterceptorContext(user, { [TENANT_ID_HEADER]: tenantIdB });

      const observable = tenantInterceptor.intercept(ctx, next);
      const res = await lastValueFrom(observable);

      expect(res.observedContext.tenantId).toBe(tenantIdB);
      expect(res.observedContext.role).toBe(TenantRole.MANAGER);
    });
  });
});
