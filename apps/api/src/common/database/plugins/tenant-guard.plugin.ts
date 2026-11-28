import { CallbackWithoutResultAndOptionalError, Query, Schema } from 'mongoose';
import { getTenantContext, TenantIsolationViolationError } from '../../tenant/tenant-context';

export function tenantGuardPlugin(schema: Schema) {
  const queryOps = [
    'find',
    'findOne',
    'findOneAndUpdate',
    'findOneAndDelete',
    'findOneAndReplace',
    'updateOne',
    'updateMany',
    'deleteOne',
    'deleteMany',
    'countDocuments',
    'distinct',
  ] as const;

  for (const op of queryOps) {
    schema.pre(
      op,
      function (this: Query<unknown, unknown>, next: CallbackWithoutResultAndOptionalError) {
        const options = this.getOptions();
        if ((options as Record<string, unknown>)?.bypassTenantGuard === true) {
          return next();
        }

        const context = getTenantContext();
        if (context?.isSystem === true || context?.isAdmin === true) {
          return next();
        }

        const filter = this.getQuery() as Record<string, unknown>;
        if (!filter || filter.tenantId === undefined || filter.tenantId === null) {
          return next(
            new TenantIsolationViolationError(
              `Tenant isolation violation: Query operation '${op}' executed on tenant collection without tenantId in filter`,
            ),
          );
        }

        next();
      },
    );
  }
}
