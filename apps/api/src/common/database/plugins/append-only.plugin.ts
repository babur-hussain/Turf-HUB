import { CallbackWithoutResultAndOptionalError, Query, Schema } from 'mongoose';

export class AppendOnlyViolationError extends Error {
  constructor(operation: string) {
    super(`Append-only violation: Operation '${operation}' is not permitted on this collection.`);
    this.name = 'AppendOnlyViolationError';
  }
}

/**
 * Mongoose plugin that enforces strictly append-only behavior on a collection.
 * Any update or delete operation throws an AppendOnlyViolationError.
 */
export function appendOnlyPlugin(schema: Schema) {
  const forbiddenOps = [
    'updateOne',
    'updateMany',
    'replaceOne',
    'findOneAndUpdate',
    'findOneAndReplace',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ] as const;

  for (const op of forbiddenOps) {
    schema.pre(
      op,
      function (this: Query<unknown, unknown>, next: CallbackWithoutResultAndOptionalError) {
        return next(new AppendOnlyViolationError(op));
      },
    );
  }
}
