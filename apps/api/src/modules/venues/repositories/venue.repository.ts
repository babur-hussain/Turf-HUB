import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Venue, VenueDocument } from '../schemas/venue.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class VenueRepository extends TenantScopedRepository<VenueDocument> {
  constructor(@InjectModel(Venue.name) venueModel: Model<VenueDocument>) {
    super(venueModel);
  }
}
