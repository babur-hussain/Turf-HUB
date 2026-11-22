import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { VenueBlock, VenueBlockDocument } from '../schemas/venue-block.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class VenueBlockRepository extends TenantScopedRepository<VenueBlockDocument> {
  constructor(@InjectModel(VenueBlock.name) venueBlockModel: Model<VenueBlockDocument>) {
    super(venueBlockModel);
  }

  async findByGround(groundId: string | Types.ObjectId): Promise<VenueBlockDocument[]> {
    return this.find({
      groundId: new Types.ObjectId(groundId),
    });
  }

  async findActiveBlocksForRange(
    groundId: string | Types.ObjectId,
    from: Date,
    to: Date,
  ): Promise<VenueBlockDocument[]> {
    return this.find({
      groundId: new Types.ObjectId(groundId),
      $or: [
        { from: { $lte: to }, to: { $gte: from } },
        { 'recurrence.type': 'WEEKLY', from: { $lte: to } },
      ],
    });
  }
}
