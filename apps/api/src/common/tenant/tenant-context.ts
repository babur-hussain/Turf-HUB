import { AsyncLocalStorage } from 'async_hooks';

export class TenantContextMissingError extends Error {
  constructor(
    message = 'Tenant context is missing. Action requires an authenticated tenant context.',
  ) {
    super(message);
    this.name = 'TenantContextMissingError';
  }
}

export class TenantIsolationViolationError extends Error {
  constructor(
    message = 'Tenant isolation violation: Query attempted on tenant-owned collection without tenantId.',
  ) {
    super(message);
    this.name = 'TenantIsolationViolationError';
  }
}

export interface TenantContextData {
  tenantId?: string;
  userId?: string;
  role?: string;
  assignedVenueIds?: string[];
  isAdmin?: boolean;
  isSystem?: boolean;
}

export const tenantStorage = new AsyncLocalStorage<TenantContextData>();

/**
 * Executes a function within an explicit TenantContext.
 */
export async function runInTenantContext<T>(
  context: TenantContextData,
  fn: () => Promise<T>,
): Promise<T> {
  return tenantStorage.run(context, fn);
}

/**
 * Returns the current active TenantContext, or undefined.
 */
export function getTenantContext(): TenantContextData | undefined {
  return tenantStorage.getStore();
}

/**
 * Returns the current active tenantId or throws TenantContextMissingError.
 */
export function getRequiredTenantId(): string {
  const context = tenantStorage.getStore();
  if (!context?.tenantId) {
    if (context?.isSystem) {
      throw new TenantContextMissingError(
        'System context cannot infer tenantId. Provide tenantId explicitly.',
      );
    }
    throw new TenantContextMissingError();
  }
  return context.tenantId;
}

/**
 * Executes a function in system context (e.g. background workers, webhooks, or super-admin scripts).
 */
export async function systemContext<T>(fn: () => Promise<T>, _reason = 'System Task'): Promise<T> {
  const existing = tenantStorage.getStore();
  const context: TenantContextData = {
    ...existing,
    isSystem: true,
    isAdmin: true,
  };
  return tenantStorage.run(context, fn);
}
