import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Ground, GroundDocument } from '../schemas/ground.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class GroundRepository extends TenantScopedRepository<GroundDocument> {
  constructor(@InjectModel(Ground.name) groundModel: Model<GroundDocument>) {
    super(groundModel);
  }
}
