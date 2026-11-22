import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { DayType } from '@turfhub/shared';

export function timeWindowsOverlap(
  start1: string,
  end1: string,
  start2: string,
  end2: string,
): boolean {
  const isOvernight1 = end1 <= start1;
  const isOvernight2 = end2 <= start2;

  // Split overnight windows into sub-windows [s, "24:00"] and ["00:00", e]
  const intervals1 = isOvernight1
    ? [
        { start: start1, end: '24:00' },
        { start: '00:00', end: end1 },
      ]
    : [{ start: start1, end: end1 }];

  const intervals2 = isOvernight2
    ? [
        { start: start2, end: '24:00' },
        { start: '00:00', end: end2 },
      ]
    : [{ start: start2, end: end2 }];

  for (const i1 of intervals1) {
    for (const i2 of intervals2) {
      if (i1.start < i2.end && i2.start < i1.end) {
        return true;
      }
    }
  }

  return false;
}

@Injectable()
export class PricingRuleRepository extends TenantScopedRepository<PricingRuleDocument> {
  constructor(@InjectModel(PricingRule.name) pricingRuleModel: Model<PricingRuleDocument>) {
    super(pricingRuleModel);
  }

  async findActiveByGround(groundId: string | Types.ObjectId): Promise<PricingRuleDocument[]> {
    return this.find({
      groundId: new Types.ObjectId(groundId),
      active: true,
    });
  }

  async findOverlappingRule(
    groundId: string | Types.ObjectId,
    rule: {
      dayType: DayType;
      dates?: Date[];
      startTime: string;
      endTime: string;
      priority: number;
    },
    excludeId?: string | Types.ObjectId,
  ): Promise<PricingRuleDocument | null> {
    const filter: Record<string, any> = {
      groundId: new Types.ObjectId(groundId),
      dayType: rule.dayType,
      priority: rule.priority,
      active: true,
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    const candidates = await this.find(filter);

    for (const existing of candidates) {
      // If SPECIFIC_DATES, only overlap if they share at least one date
      if (rule.dayType === DayType.SPECIFIC_DATES) {
        const dates1 = (rule.dates || []).map(d => new Date(d).toISOString().slice(0, 10));
        const dates2 = (existing.dates || []).map(d => new Date(d).toISOString().slice(0, 10));
        const hasCommonDate = dates1.some(d => dates2.includes(d));
        if (!hasCommonDate) continue;
      }

      if (timeWindowsOverlap(rule.startTime, rule.endTime, existing.startTime, existing.endTime)) {
        return existing;
      }
    }

    return null;
  }
}
