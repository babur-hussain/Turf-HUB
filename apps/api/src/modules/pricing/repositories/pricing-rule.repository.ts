import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class PricingRuleRepository extends TenantScopedRepository<PricingRuleDocument> {
  constructor(@InjectModel(PricingRule.name) pricingRuleModel: Model<PricingRuleDocument>) {
    super(pricingRuleModel);
  }
}
