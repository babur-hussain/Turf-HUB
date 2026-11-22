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
}
