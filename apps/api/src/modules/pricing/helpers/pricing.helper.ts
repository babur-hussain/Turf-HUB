import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import { DayType, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';

@Injectable()
export class PricingHelper {
  constructor(
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
  ) {}

  /**
   * Resolves the price in paise for a given ground at slotStart timestamp.
   * Priority hierarchy: SPECIFIC_DATES > WEEKDAY/WEEKEND > ALL, breaking ties by priority desc.
   */
  async resolvePrice(
    groundId: string | Types.ObjectId,
    slotStart: Date,
    tenantId?: string | Types.ObjectId,
  ): Promise<number> {
    const groundOid = new Types.ObjectId(groundId);
    const groundFilter: any = { _id: groundOid };
    if (tenantId) {
      groundFilter.tenantId = new Types.ObjectId(tenantId);
    }
    const ground = await this.groundModel.findOne(groundFilter, null, { bypassTenantGuard: true }).exec();
    if (!ground) {
      throw new Error(`Ground not found: ${groundId}`);
    }

    const venue = await this.venueModel.findById(ground.venueId, null, { bypassTenantGuard: true }).exec();
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;

    // Convert slotStart UTC to local time in venue's timezone
    const zonedTime = toZonedTime(slotStart, timezone);
    const dateStr = format(zonedTime, 'yyyy-MM-dd', { timeZone: timezone });
    const timeStr = format(zonedTime, 'HH:mm', { timeZone: timezone });
    const dayOfWeek = zonedTime.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    const filter: Record<string, any> = {
      groundId: groundOid,
      active: true,
      $or: [
        { validFrom: { $exists: false } },
        { validFrom: null },
        { validFrom: { $lte: slotStart } },
      ],
      $and: [
        {
          $or: [
            { validTo: { $exists: false } },
            { validTo: null },
            { validTo: { $gte: slotStart } },
          ],
        },
      ],
    };

    if (tenantId) {
      filter.tenantId = new Types.ObjectId(tenantId);
    }

    const rules = await this.pricingRuleModel.find(filter).sort({ priority: -1 }).exec();

    // 1. SPECIFIC_DATES
    const specificDateRule = rules.find(r => {
      if (r.dayType !== DayType.SPECIFIC_DATES || !r.dates?.length) return false;
      const matchesDate = r.dates.some(d => {
        const dStr = format(toZonedTime(d, timezone), 'yyyy-MM-dd', { timeZone: timezone });
        return dStr === dateStr;
      });
      return matchesDate && r.startTime <= timeStr && timeStr < r.endTime;
    });

    if (specificDateRule) {
      return specificDateRule.pricePaise;
    }

    // 2. WEEKDAY / WEEKEND
    const targetDayType = isWeekend ? DayType.WEEKEND : DayType.WEEKDAY;
    const dayTypeRule = rules.find(
      r => r.dayType === targetDayType && r.startTime <= timeStr && timeStr < r.endTime,
    );

    if (dayTypeRule) {
      return dayTypeRule.pricePaise;
    }

    // 3. ALL
    const allRule = rules.find(
      r => r.dayType === DayType.ALL && r.startTime <= timeStr && timeStr < r.endTime,
    );

    if (allRule) {
      return allRule.pricePaise;
    }

    // Fallback: any matching rule with the highest priority
    const fallbackRule = rules.find(r => r.startTime <= timeStr && timeStr < r.endTime);
    if (fallbackRule) {
      return fallbackRule.pricePaise;
    }

    // Default rate if no rules configured: ₹1,000 (100000 paise)
    return 100000;
  }
}
