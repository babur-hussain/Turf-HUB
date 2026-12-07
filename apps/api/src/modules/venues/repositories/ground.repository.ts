import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Ground, GroundDocument } from '../schemas/ground.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { GroundStatus } from '@turfhub/shared';

@Injectable()
export class GroundRepository extends TenantScopedRepository<GroundDocument> {
  constructor(@InjectModel(Ground.name) groundModel: Model<GroundDocument>) {
    super(groundModel);
  }

  async findByVenue(venueId: string | Types.ObjectId): Promise<GroundDocument[]> {
    return this.find({
      venueId: new Types.ObjectId(venueId),
      deletedAt: null,
    });
  }

  async findActiveByVenue(venueId: string | Types.ObjectId): Promise<GroundDocument[]> {
    return this.find({
      venueId: new Types.ObjectId(venueId),
      status: GroundStatus.ACTIVE,
      deletedAt: null,
    });
  }

  async updateStatus(
    groundId: string | Types.ObjectId,
    status: GroundStatus,
  ): Promise<GroundDocument | null> {
    return this.findByIdAndUpdate(groundId, { $set: { status } });
  }

  async softDelete(groundId: string | Types.ObjectId): Promise<GroundDocument | null> {
    return this.findByIdAndUpdate(groundId, { $set: { deletedAt: new Date() } });
  }

  async findByIdUnscoped(groundId: string | Types.ObjectId): Promise<GroundDocument | null> {
    return (this.model as any)
      .findOne({ _id: new Types.ObjectId(groundId), deletedAt: null }, null, {
        bypassTenantGuard: true,
      })
      .exec();
  }

  async findByIdsUnscoped(groundIds: (string | Types.ObjectId)[]): Promise<GroundDocument[]> {
    return (this.model as any)
      .find(
        {
          _id: { $in: groundIds.map(id => new Types.ObjectId(id)) },
          deletedAt: null,
        },
        null,
        { bypassTenantGuard: true },
      )
      .exec();
  }

  async adminFindByVenue(venueId: string | Types.ObjectId): Promise<GroundDocument[]> {
    return (this.model as any)
      .find({ venueId: new Types.ObjectId(venueId), deletedAt: null }, null, {
        bypassTenantGuard: true,
      })
      .sort({ createdAt: 1 })
      .exec();
  }

  async updateByIdWithTenant(
    groundId: string | Types.ObjectId,
    tenantId: Types.ObjectId,
    update: Record<string, any>,
    session?: any,
  ): Promise<GroundDocument | null> {
    return (this.model as any)
      .findOneAndUpdate(
        { _id: new Types.ObjectId(groundId), tenantId, deletedAt: null },
        { $set: update },
        { new: true, bypassTenantGuard: true, ...(session ? { session } : {}) },
      )
      .exec();
  }
}
