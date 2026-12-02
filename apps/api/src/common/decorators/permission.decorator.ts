import { SetMetadata } from '@nestjs/common';
import { TenantPermission } from '@turfhub/shared';

export const TENANT_PERMISSION_KEY = 'tenantPermission';
export const RequireTenantPermission = (permission: TenantPermission) =>
  SetMetadata(TENANT_PERMISSION_KEY, permission);
