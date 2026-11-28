import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@turfhub/shared';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { PricingHelper } from '../helpers/pricing.helper';

export interface UncoveredWindow {
  date: string;
  startTime: string;
  endTime: string;
}

export interface PricingCoverageResult {
  covered: boolean;
  uncoveredWindows: UncoveredWindow[];
}

@Injectable()
export class PricingCoverageService {
  constructor(
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
  ) {}

  /**
   * Verifies that every slot inside operating hours for the next `days` (default 60)
   * resolves to a price. Evaluates in memory in milliseconds.
   */
  async check(
    groundId: string | Types.ObjectId,
    tenantId?: string | Types.ObjectId,
    days = 60,
  ): Promise<PricingCoverageResult> {
    const groundOid = new Types.ObjectId(groundId);
    const ground = await this.groundModel
      .findById(groundOid, null, { bypassTenantGuard: true } as any)
      .exec();

    if (!ground) {
      throw new Error(`Ground not found: ${groundId}`);
    }

    const venue = await this.venueModel
      .findById(ground.venueId, null, { bypassTenantGuard: true } as any)
      .exec();

    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const weekendDays: number[] = (venue as any)?.weekendDays || [0, 6];
    const durationMinutes = ground.slotDurationMinutes || 60;
    const uncoveredWindows: UncoveredWindow[] = [];

    const now = new Date();
    const todayZoned = toZonedTime(now, timezone);

    // Fetch all active rules once to avoid thousands of roundtrips
    const effectiveTenantId = tenantId
      ? new Types.ObjectId(tenantId)
      : ground.tenantId || venue?.tenantId;
    const ruleFilter: Record<string, any> = {
      groundId: groundOid,
      active: true,
    };
    if (effectiveTenantId) {
      ruleFilter.tenantId = effectiveTenantId;
    }
    const rules = await this.pricingRuleModel
      .find(ruleFilter, null, { bypassTenantGuard: true })
      .sort({ priority: -1, createdAt: -1 })
      .lean()
      .exec();

    if (!rules || rules.length === 0) {
      return {
        covered: false,
        uncoveredWindows: [
          {
            date: format(todayZoned, 'yyyy-MM-dd', { timeZone: timezone }),
            startTime: ground.operatingHours?.[0]?.open || '06:00',
            endTime: ground.operatingHours?.[0]?.close || '23:00',
          },
        ],
      };
    }

    for (let dayOffset = 0; dayOffset < days; dayOffset++) {
      const currentZoned = addDays(todayZoned, dayOffset);
      const dayOfWeek = currentZoned.getDay();
      const dateStr = format(currentZoned, 'yyyy-MM-dd', { timeZone: timezone });
      const nextDateStr = format(addDays(currentZoned, 1), 'yyyy-MM-dd', { timeZone: timezone });

      const windows = ground.operatingHours.filter(h => h.dayOfWeek === dayOfWeek);

      for (const opHour of windows) {
        const [openHour, openMin] = opHour.open.split(':').map(Number);
        const [closeHour, closeMin] = opHour.close.split(':').map(Number);

        const openMinute = (openHour || 0) * 60 + (openMin || 0);
        let endMinute = (closeHour || 0) * 60 + (closeMin || 0);

        if (endMinute <= openMinute) {
          endMinute += 24 * 60; // Overnight
        }

        let currentMinute = openMinute;
        while (currentMinute + durationMinutes <= endMinute) {
          const slotStartMinute = currentMinute;
          const slotEndMinute = currentMinute + durationMinutes;

          const startTargetDate = slotStartMinute >= 1440 ? nextDateStr : dateStr;
          const startMinuteOfDay =
            slotStartMinute >= 1440 ? slotStartMinute - 1440 : slotStartMinute;
          const startH = Math.floor(startMinuteOfDay / 60);
          const startM = startMinuteOfDay % 60;

          const endMinuteOfDay = slotEndMinute >= 1440 ? slotEndMinute - 1440 : slotEndMinute;
          const endH = Math.floor(endMinuteOfDay / 60);
          const endM = endMinuteOfDay % 60;

          const startStr = `${startTargetDate} ${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00`;
          const localStartTimeStr = `${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}`;
          const localEndTimeStr = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;

          const utcStart = fromZonedTime(startStr, timezone);

          // Skip past slots that ended before now (cannot be booked retrospectively)
          if (utcStart < now) {
            currentMinute += durationMinutes;
            continue;
          }

          try {
            const price = PricingHelper.resolveSlotPriceInMemory(
              utcStart,
              rules as any,
              timezone,
              weekendDays,
            );
            if (price === undefined || price === null || isNaN(price)) {
              uncoveredWindows.push({
                date: dateStr,
                startTime: localStartTimeStr,
                endTime: localEndTimeStr,
              });
            }
          } catch {
            uncoveredWindows.push({
              date: dateStr,
              startTime: localStartTimeStr,
              endTime: localEndTimeStr,
            });
          }

          currentMinute += durationMinutes;
        }
      }
    }

    return {
      covered: uncoveredWindows.length === 0,
      uncoveredWindows,
    };
  }
}
