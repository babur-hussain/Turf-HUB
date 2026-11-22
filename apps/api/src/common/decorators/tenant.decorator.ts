import { SetMetadata } from '@nestjs/common';
import { TenantRole } from '@turfhub/shared';

export const REQUIRE_TENANT_KEY = 'requireTenant';
export const RequireTenant = () => SetMetadata(REQUIRE_TENANT_KEY, true);

export const TENANT_ROLES_KEY = 'tenantRoles';
export const TenantRoles = (...roles: TenantRole[]) => SetMetadata(TENANT_ROLES_KEY, roles);
