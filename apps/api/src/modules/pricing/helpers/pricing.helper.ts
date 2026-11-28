import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import { DayType, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';

export function matchesTimeWindow(timeStr: string, startTime: string, endTime: string): boolean {
  if (endTime <= startTime) {
    // Overnight window (e.g. 18:00 to 02:00)
    return timeStr >= startTime || timeStr < endTime;
  }
  // Standard window (e.g. 06:00 to 18:00)
  return startTime <= timeStr && timeStr < endTime;
}

@Injectable()
export class PricingHelper {
  constructor(
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
  ) {}

  /**
   * Resolves the price in paise for a given ground at slotStart timestamp.
   * Priority hierarchy:
   * 1. SPECIFIC_DATES
   * 2. WEEKDAY / WEEKEND (venue/tenant weekend definition)
   * 3. ALL
   * Tie-breaker: higher priority descending, then most recent createdAt descending.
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
    const ground = await this.groundModel
      .findOne(groundFilter, null, { bypassTenantGuard: true })
      .exec();
    if (!ground) {
      throw new Error(`Ground not found: ${groundId}`);
    }

    const venue = await this.venueModel
      .findById(ground.venueId, null, { bypassTenantGuard: true })
      .exec();
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const weekendDays: number[] = (venue as any)?.weekendDays || [0, 6];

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

    const effectiveTenantId = tenantId || (ground as any)?.tenantId || venue?.tenantId;
    if (effectiveTenantId) {
      filter.tenantId = new Types.ObjectId(effectiveTenantId);
    }

    // Sort by priority desc, createdAt desc
    const rules = await this.pricingRuleModel
      .find(filter, null, { bypassTenantGuard: true })
      .sort({ priority: -1, createdAt: -1 })
      .exec();

    return PricingHelper.resolveSlotPriceInMemory(slotStart, rules, timezone, weekendDays);
  }

  /**
   * Pure in-memory price resolution for a single slot.
   * Shared by resolvePrice and resolveBatchPrices for 100% equivalence.
   */
  static resolveSlotPriceInMemory(
    slotStart: Date,
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
  ): number {
    const zonedTime = toZonedTime(slotStart, timezone);
    const dateStr = format(zonedTime, 'yyyy-MM-dd', { timeZone: timezone });
    const timeStr = format(zonedTime, 'HH:mm', { timeZone: timezone });
    const dayOfWeek = zonedTime.getDay();
    const isWeekend = weekendDays.includes(dayOfWeek);

    // Active rules sorted: specific dates > weekend/weekday > all (with priority desc, createdAt desc)
    // Filter active validFrom/validTo for this slotStart
    const validRules = rules.filter(r => {
      if (!r.active) return false;
      if (r.validFrom && r.validFrom > slotStart) {
        // If validFrom is on the same calendar date in venue timezone as the slot, it applies to the entire day
        const ruleDateStr = format(toZonedTime(r.validFrom, timezone), 'yyyy-MM-dd', {
          timeZone: timezone,
        });
        if (ruleDateStr !== dateStr) {
          return false;
        }
      }
      if (r.validTo && r.validTo < slotStart) return false;
      return true;
    });

    // 1. SPECIFIC_DATES
    const specificDateRule = validRules.find(r => {
      if (r.dayType !== DayType.SPECIFIC_DATES || !r.dates?.length) return false;
      const matchesDate = r.dates.some(d => {
        const dStr = format(toZonedTime(d, timezone), 'yyyy-MM-dd', { timeZone: timezone });
        return dStr === dateStr;
      });
      return matchesDate && matchesTimeWindow(timeStr, r.startTime, r.endTime);
    });

    if (specificDateRule) {
      return specificDateRule.pricePaise;
    }

    // 2. WEEKDAY / WEEKEND
    const targetDayType = isWeekend ? DayType.WEEKEND : DayType.WEEKDAY;
    const dayTypeRule = validRules.find(
      r => r.dayType === targetDayType && matchesTimeWindow(timeStr, r.startTime, r.endTime),
    );

    if (dayTypeRule) {
      return dayTypeRule.pricePaise;
    }

    // 3. ALL
    const allRule = validRules.find(
      r => r.dayType === DayType.ALL && matchesTimeWindow(timeStr, r.startTime, r.endTime),
    );

    if (allRule) {
      return allRule.pricePaise;
    }

    throw new Error(`No active pricing rule found at ${dateStr} ${timeStr} (${timezone}).`);
  }

  /**
   * Resolves prices for multiple slots in memory with ZERO N+1 queries.
   */
  static resolveBatchPrices(
    slots: { startTime: Date }[],
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
  ): number[] {
    // Sort rules once: priority desc, createdAt desc
    const sortedRules = [...rules].sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const bCreated = (b as any).createdAt ? new Date((b as any).createdAt).getTime() : 0;
      const aCreated = (a as any).createdAt ? new Date((a as any).createdAt).getTime() : 0;
      return bCreated - aCreated;
    });

    return slots.map(s =>
      PricingHelper.resolveSlotPriceInMemory(s.startTime, sortedRules, timezone, weekendDays),
    );
  }
}
