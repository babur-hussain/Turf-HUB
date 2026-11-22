import {
  ClientSession,
  FilterQuery,
  Model,
  PipelineStage,
  ProjectionType,
  QueryOptions,
  Types,
  UpdateQuery,
} from 'mongoose';
import { getRequiredTenantId, getTenantContext } from '../tenant/tenant-context';

export abstract class TenantScopedRepository<T> {
  protected constructor(protected readonly model: Model<T>) {}

  getTenantId(): Types.ObjectId {
    const tenantIdStr = getRequiredTenantId();
    return new Types.ObjectId(tenantIdStr);
  }

  protected scopeFilter(filter: FilterQuery<T> = {}): FilterQuery<T> {
    const tenantId = this.getTenantId();
    return {
      ...filter,
      tenantId,
    };
  }

  async find(
    filter: FilterQuery<T> = {},
    projection?: ProjectionType<T> | null,
    options?: QueryOptions<T> | null,
  ): Promise<T[]> {
    const scopedFilter = this.scopeFilter(filter);
    return this.model.find(scopedFilter, projection, options).exec() as Promise<T[]>;
  }

  async findOne(
    filter: FilterQuery<T>,
    projection?: ProjectionType<T> | null,
    options?: QueryOptions<T> | null,
  ): Promise<T | null> {
    const scopedFilter = this.scopeFilter(filter);
    return this.model.findOne(scopedFilter, projection, options).exec() as Promise<T | null>;
  }

  async findById(
    id: string | Types.ObjectId,
    projection?: ProjectionType<T> | null,
    options?: QueryOptions<T> | null,
  ): Promise<T | null> {
    const scopedFilter = this.scopeFilter({ _id: id } as FilterQuery<T>);
    return this.model.findOne(scopedFilter, projection, options).exec() as Promise<T | null>;
  }

  async create(doc: Partial<T>, options?: { session?: ClientSession }): Promise<T> {
    const tenantId = this.getTenantId();
    const payload = {
      ...doc,
      tenantId,
    };
    if (options?.session) {
      const created = await (this.model.create as any)([payload], { session: options.session });
      return created[0] as T;
    }
    const created = await (this.model.create as any)(payload);
    return created as T;
  }

  async updateOne(
    filter: FilterQuery<T>,
    update: UpdateQuery<T>,
    options?: Record<string, unknown>,
  ) {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.updateOne as any)(scopedFilter, update, options).exec();
  }

  async updateMany(
    filter: FilterQuery<T>,
    update: UpdateQuery<T>,
    options?: Record<string, unknown>,
  ) {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.updateMany as any)(scopedFilter, update, options).exec();
  }

  async findOneAndUpdate(
    filter: FilterQuery<T>,
    update: UpdateQuery<T>,
    options?: QueryOptions<T>,
  ): Promise<T | null> {
    const scopedFilter = this.scopeFilter(filter);
    return this.model
      .findOneAndUpdate(scopedFilter, update, { new: true, ...options })
      .exec() as Promise<T | null>;
  }

  async findByIdAndUpdate(
    id: string | Types.ObjectId,
    update: UpdateQuery<T>,
    options?: QueryOptions<T>,
  ): Promise<T | null> {
    const scopedFilter = this.scopeFilter({ _id: new Types.ObjectId(id) } as FilterQuery<T>);
    return this.model
      .findOneAndUpdate(scopedFilter, update, { new: true, ...options })
      .exec() as Promise<T | null>;
  }

  async deleteOne(filter: FilterQuery<T>, options?: Record<string, unknown>) {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.deleteOne as any)(scopedFilter, options).exec();
  }

  async deleteById(id: string | Types.ObjectId, options?: Record<string, unknown>) {
    const scopedFilter = this.scopeFilter({ _id: new Types.ObjectId(id) } as FilterQuery<T>);
    return (this.model.deleteOne as any)(scopedFilter, options).exec();
  }

  async findByIdAndDelete(id: string | Types.ObjectId, options?: Record<string, unknown>) {
    return this.deleteById(id, options);
  }

  async deleteMany(filter: FilterQuery<T>, options?: Record<string, unknown>) {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.deleteMany as any)(scopedFilter, options).exec();
  }

  async count(filter: FilterQuery<T> = {}, options?: Record<string, unknown>): Promise<number> {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.countDocuments as any)(scopedFilter, options).exec();
  }

  async countDocuments(
    filter: FilterQuery<T> = {},
    options?: Record<string, unknown>,
  ): Promise<number> {
    const scopedFilter = this.scopeFilter(filter);
    return (this.model.countDocuments as any)(scopedFilter, options).exec();
  }

  async aggregate<R = unknown>(
    pipeline: PipelineStage[],
    options?: { session?: ClientSession },
  ): Promise<R[]> {
    const tenantId = this.getTenantId();
    const scopedPipeline: PipelineStage[] = [{ $match: { tenantId } }, ...pipeline];
    let agg = this.model.aggregate<R>(scopedPipeline);
    if (options?.session) {
      agg = agg.session(options.session);
    }
    return agg.exec();
  }

  get rawModel(): Model<T> {
    const ctx = getTenantContext();
    if (!ctx?.isSystem && !ctx?.isAdmin) {
      throw new Error('Direct rawModel access requires systemContext or admin privileges');
    }
    return this.model;
  }
}
