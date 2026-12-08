import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { differenceInCalendarDays, parseISO, addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  VenueStatus,
  GroundStatus,
  SlotStatus,
  SportType,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { PricingRule, PricingRuleDocument } from '../../pricing/schemas/pricing-rule.schema';
import { PublicSlotReader } from './public-slot-reader.service';
import {
  PricingHelper,
  PricingResolutionContext,
  ResolvedSlotPriceDetail,
} from '../../pricing/helpers/pricing.helper';
import { RedisService } from '../../../database/redis.service';
import { SlotWaitlistRepository } from '../repositories/slot-waitlist.repository';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';
import {
  DayAvailabilityResponseDto,
  RangeAvailabilityResponseDto,
  GroundAvailabilityDto,
  SlotItemDto,
  RangeDateSummaryDto,
} from '../dto/availability.dto';

@Injectable()
export class AvailabilityService {
  private readonly STAMPEDE_TTL_SECONDS = 10;

  constructor(
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
    private readonly publicSlotReader: PublicSlotReader,
    private readonly redisService: RedisService,
    @Optional() private readonly waitlistRepo?: SlotWaitlistRepository,
    @Optional() private readonly adminSettingsService?: AdminSettingsService,
  ) {}

  /**
   * Retrieves day availability per ground for a venue.
   * Cached for 10 seconds via Redis stampede shield + version counter.
   * If a slot is HELD by the current authenticated user, caching is skipped.
   */
  async getVenueDayAvailability(
    venueIdInput: string,
    dateStr: string,
    sport?: SportType,
    groundIdInput?: string,
    currentUserId?: string,
  ): Promise<DayAvailabilityResponseDto> {
    const venueOid = new Types.ObjectId(venueIdInput);

    // 1. Verify Venue is LIVE
    const venue = await this.venueModel
      .findById(venueOid, null, { bypassTenantGuard: true })
      .exec();

    if (!venue || venue.deletedAt || venue.status !== VenueStatus.LIVE) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Venue not found',
      });
    }

    const timezone = venue.timezone || DEFAULT_TIMEZONE;
    const versionKey = `public:avail:ver:${venue.id}:${dateStr}`;
    const version = (await this.redisService.get(versionKey)) || '1';

    const cacheKey = `public:avail:${venue.id}:${dateStr}:${sport || 'all'}:${groundIdInput || 'all'}:v${version}`;

    // Read cache only if unauthenticated (authenticated users can have HELD_BY_YOU slots)
    if (!currentUserId) {
      const cached = await this.redisService.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached);
        } catch {
          // ignore cache parse error
        }
      }
    }

    // 2. Fetch Active Grounds
    const groundFilter: any = {
      venueId: venue._id,
      status: GroundStatus.ACTIVE,
      deletedAt: null,
    };
    if (sport) groundFilter.sport = sport;
    if (groundIdInput) groundFilter._id = new Types.ObjectId(groundIdInput);

    const grounds = await this.groundModel
      .find(groundFilter, null, { bypassTenantGuard: true })
      .exec();

    if (grounds.length === 0) {
      return {
        venueId: venue.id,
        date: dateStr,
        timezone,
        grounds: [],
      };
    }

    const groundOids = grounds.map(g => g._id);

    // 3. Calculate UTC bounds for this date in venue's timezone
    // Include +4 hours buffer for late night/overnight slots belonging to this day's schedule
    const fromUtc = fromZonedTime(`${dateStr} 00:00:00`, timezone);
    const toUtc = fromZonedTime(`${dateStr} 23:59:59.999`, timezone);
    const bufferToUtc = new Date(toUtc.getTime() + 4 * 3600000);

    const slots = await this.publicSlotReader.findDaySlots(
      venue._id,
      groundOids,
      fromUtc,
      bufferToUtc,
    );

    // 4. Batch fetch pricing rules for all grounds
    const allRules = await this.pricingRuleModel
      .find(
        {
          groundId: { $in: groundOids },
          active: true,
        },
        null,
        { bypassTenantGuard: true },
      )
      .exec();

    const rulesByGround = new Map<string, PricingRuleDocument[]>();
    for (const rule of allRules) {
      const gid = rule.groundId.toString();
      if (!rulesByGround.has(gid)) {
        rulesByGround.set(gid, []);
      }
      rulesByGround.get(gid)!.push(rule);
    }

    // 5. Group slots by ground & resolve prices
    const now = new Date();
    const weekendDays: number[] = (venue as any).weekendDays || [0, 6];
    let containsHeldByYou = false;
    const waitlistedSet =
      currentUserId && this.waitlistRepo && slots.length > 0
        ? new Set(
            await this.waitlistRepo.findActiveSlotIdsForUserAtVenue(
              currentUserId,
              venue.id,
              slots.map(s => s._id),
            ),
          )
        : new Set<string>();

    const groundsResponse: GroundAvailabilityDto[] = [];

    for (const ground of grounds) {
      const gid = ground._id.toString();
      const cutoffMinutes = ground.bookingCutoffMinutes ?? 30;
      const cutoffTime = new Date(now.getTime() + cutoffMinutes * 60000);

      // Filter slots that belong to this ground and this day's schedule
      const groundSlots = slots
        .filter(s => s.groundId.equals(ground._id))
        .filter(s => {
          const slotZoned = toZonedTime(s.startTime, timezone);
          const slotDateStr = format(slotZoned, 'yyyy-MM-dd', { timeZone: timezone });
          const slotTimeStr = format(slotZoned, 'HH:mm', { timeZone: timezone });

          // 1. If slot falls on calendar dateStr
          if (slotDateStr === dateStr) {
            // Check if this early morning slot actually belongs to yesterday's overnight schedule
            const prevZoned = addDays(parseISO(dateStr), -1);
            const prevDayOfWeek = prevZoned.getDay();
            const prevOpHours = ground.operatingHours.filter(h => h.dayOfWeek === prevDayOfWeek);
            const isYesterdayOvernight = prevOpHours.some(h => {
              const [oH] = h.open.split(':').map(Number);
              const [cH] = h.close.split(':').map(Number);
              if ((cH ?? 0) <= (oH ?? 0)) {
                return slotTimeStr < h.close;
              }
              return false;
            });

            // Check if today also covers this time
            const todayDayOfWeek = parseISO(dateStr).getDay();
            const todayOpHours = ground.operatingHours.filter(h => h.dayOfWeek === todayDayOfWeek);
            const isTodayCovered = todayOpHours.some(h => {
              return slotTimeStr >= h.open && (slotTimeStr < h.close || h.close <= h.open);
            });

            if (isYesterdayOvernight && !isTodayCovered) {
              return false; // Belongs to yesterday's overnight schedule
            }
            return true;
          }

          // 2. If overnight slot on nextDayDateStr, check if today's overnight operating hours cover it
          const nextDayDateStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd');
          if (slotDateStr === nextDayDateStr) {
            const todayDayOfWeek = parseISO(dateStr).getDay();
            const opHours = ground.operatingHours.filter(h => h.dayOfWeek === todayDayOfWeek);
            return opHours.some(h => {
              const [oH] = h.open.split(':').map(Number);
              const [cH] = h.close.split(':').map(Number);
              return (cH ?? 0) <= (oH ?? 0) && slotTimeStr < h.close;
            });
          }

          return false;
        });

      const groundRules = rulesByGround.get(gid) || [];
      const policy = this.adminSettingsService
        ? await this.adminSettingsService.getPricingPolicy().catch(() => undefined)
        : undefined;

      const bookedOrHeldSlotsCount = groundSlots.filter(
        s =>
          s.status === SlotStatus.BOOKED ||
          (s.status === SlotStatus.HELD && s.heldUntil && s.heldUntil > now),
      ).length;
      const occupancyPct =
        groundSlots.length > 0
          ? Math.round((bookedOrHeldSlotsCount * 100) / groundSlots.length)
          : 0;

      const pricingContext: PricingResolutionContext = {
        now,
        occupancyPct,
        dynamicPricingEnabled: policy?.dynamicPricingEnabled,
        minPricePaise: policy?.minSlotPricePaise,
        maxPricePaise: policy?.maxSlotPricePaise,
        maxSurgeBps: policy?.maxSurgeBps,
        maxDiscountBps: policy?.maxDiscountBps,
      };

      let slotPriceDetails: ResolvedSlotPriceDetail[] = [];
      try {
        slotPriceDetails = PricingHelper.resolveBatchDetailedPrices(
          groundSlots,
          groundRules,
          timezone,
          weekendDays,
          pricingContext,
        );
      } catch {
        const fallback = venue.minPricePaise || 100000;
        slotPriceDetails = groundSlots.map(() => ({
          basePricePaise: fallback,
          finalPricePaise: fallback,
          isDynamic: false,
          dynamicDeltaPaise: 0,
          hasManualOverride: false,
          isLockedOverride: false,
          appliedRules: [],
        }));
      }

      const slotItems: SlotItemDto[] = [];
      let nextAvailableSlot: Date | null = null;

      let idx = 0;
      while (idx < groundSlots.length) {
        const firstSlot = groundSlots[idx]!;
        const firstDetail = slotPriceDetails[idx];
        const mergedGroupKey = firstDetail?.mergedBlock?.groupKey;

        // Collect all consecutive slots belonging to the same merged session block
        const runIndices: number[] = [idx];
        if (mergedGroupKey) {
          let nextIdx = idx + 1;
          while (nextIdx < groundSlots.length) {
            const prevSlot = groundSlots[nextIdx - 1]!;
            const nextSlot = groundSlots[nextIdx]!;
            const nextDetail = slotPriceDetails[nextIdx];
            if (
              nextDetail?.mergedBlock?.groupKey === mergedGroupKey &&
              prevSlot.endTime.getTime() === nextSlot.startTime.getTime()
            ) {
              runIndices.push(nextIdx);
              nextIdx++;
            } else {
              break;
            }
          }
        }

        const isMergedSession = Boolean(mergedGroupKey && runIndices.length > 1);
        const lastSlot = groundSlots[runIndices[runIndices.length - 1]!]!;
        const runSlots = runIndices.map(rIdx => groundSlots[rIdx]!);
        const runDetails = runIndices.map(rIdx => slotPriceDetails[rIdx]);

        const pricePaise = isMergedSession
          ? runDetails.reduce(
              (sum, d) => sum + (d?.finalPricePaise || venue.minPricePaise || 100000),
              0,
            )
          : firstDetail?.finalPricePaise || venue.minPricePaise || 100000;
        const basePricePaise = isMergedSession
          ? runDetails.reduce((sum, d) => sum + (d?.basePricePaise ?? d?.finalPricePaise ?? 0), 0)
          : (firstDetail?.basePricePaise ?? pricePaise);
        const isDynamic = runDetails.some(d => Boolean(d?.isDynamic));
        const hasManualOverride = runDetails.some(d => Boolean(d?.hasManualOverride));
        const durationMinutes = Math.max(
          15,
          Math.round((lastSlot.endTime.getTime() - firstSlot.startTime.getTime()) / 60000),
        );

        let priceTag: string | undefined;
        if (isMergedSession) {
          priceTag =
            firstDetail?.mergedBlock?.name || firstDetail?.overrideName || 'Merged Session';
        } else if (hasManualOverride) {
          priceTag = firstDetail?.overrideName || 'Special Rate';
        } else if (isDynamic && firstDetail) {
          priceTag = firstDetail.dynamicDeltaPaise > 0 ? 'Surge' : 'Deal';
        }

        const getSingleSlotState = (s: typeof firstSlot) => {
          const isHeldByMe =
            s.status === SlotStatus.HELD &&
            s.heldUntil &&
            s.heldUntil > now &&
            currentUserId &&
            s.heldByUserId?.toString() === currentUserId;
          if (isHeldByMe) {
            return {
              state: 'HELD_BY_YOU' as const,
              reason: 'Reserved by You',
              secondsLeft: Math.max(0, Math.round((s.heldUntil!.getTime() - now.getTime()) / 1000)),
            };
          }
          if (s.startTime < now) {
            return { state: 'PAST' as const, reason: 'Past', secondsLeft: undefined };
          }
          if (s.startTime < cutoffTime) {
            return { state: 'TOO_SOON' as const, reason: 'Cutoff Closed', secondsLeft: undefined };
          }
          if (
            s.status === SlotStatus.AVAILABLE ||
            (s.status === SlotStatus.HELD && s.heldUntil && s.heldUntil <= now)
          ) {
            return { state: 'AVAILABLE' as const, reason: undefined, secondsLeft: undefined };
          }
          return {
            state: 'UNAVAILABLE' as const,
            reason:
              s.status === SlotStatus.BOOKED
                ? 'Already Booked'
                : s.status === SlotStatus.HELD
                  ? 'Slot on Hold'
                  : 'Unavailable',
            secondsLeft: undefined,
          };
        };

        const subStates = runSlots.map(getSingleSlotState);
        let state: SlotItemDto['state'];
        let reason: string | undefined;
        let secondsLeft: number | undefined;

        if (subStates.every(st => st.state === 'HELD_BY_YOU')) {
          state = 'HELD_BY_YOU';
          reason = 'Reserved by You';
          containsHeldByYou = true;
          const secs = subStates
            .map(st => st.secondsLeft)
            .filter((v): v is number => v !== undefined);
          secondsLeft = secs.length > 0 ? Math.min(...secs) : undefined;
        } else if (subStates.every(st => st.state === 'AVAILABLE')) {
          state = 'AVAILABLE';
          if (!nextAvailableSlot) {
            nextAvailableSlot = firstSlot.startTime;
          }
        } else if (subStates.every(st => st.state === 'PAST')) {
          state = 'PAST';
          reason = 'Past';
        } else if (subStates.some(st => st.state === 'UNAVAILABLE')) {
          state = 'UNAVAILABLE';
          reason =
            subStates.find(st => st.reason === 'Already Booked')?.reason ||
            subStates.find(st => st.reason === 'Slot on Hold')?.reason ||
            'Unavailable';
        } else if (subStates.some(st => st.state === 'TOO_SOON')) {
          state = 'TOO_SOON';
          reason = 'Cutoff Closed';
        } else {
          state = 'UNAVAILABLE';
          reason = 'Unavailable';
        }

        const runSlotIds = runSlots.map(s => s._id.toString());
        const primarySlotId = runSlotIds[0]!;
        slotItems.push({
          slotId: primarySlotId,
          ...(isMergedSession ? { slotIds: runSlotIds, mergedSlotCount: runSlotIds.length } : {}),
          startTime: firstSlot.startTime,
          endTime: lastSlot.endTime,
          durationMinutes,
          ...(isMergedSession ? { isMergedSession: true } : {}),
          state,
          reason,
          pricePaise,
          basePricePaise,
          isDynamic,
          hasManualOverride,
          ...(priceTag ? { priceTag } : {}),
          secondsLeft,
          isWaitlisted: currentUserId ? runSlotIds.some(id => waitlistedSet.has(id)) : undefined,
        });

        idx += runIndices.length;
      }

      const availablePrices = slotItems.map(s => s.pricePaise);
      const minPricePaise =
        availablePrices.length > 0 ? Math.min(...availablePrices) : venue.minPricePaise || 0;
      const maxPricePaise =
        availablePrices.length > 0 ? Math.max(...availablePrices) : venue.minPricePaise || 0;

      groundsResponse.push({
        id: ground.id,
        name: ground.name,
        sport: ground.sport,
        sizeLabel: ground.sizeLabel,
        slotDurationMinutes: ground.slotDurationMinutes,
        allowedSessionDurations: ground.allowedSessionDurations?.length
          ? ground.allowedSessionDurations
          : [ground.slotDurationMinutes || 60],
        sessionPackageDiscounts: (ground.sessionPackageDiscounts || []).filter(
          p => p.active !== false,
        ),
        minBookingSlots: ground.minBookingSlots || 1,
        maxBookingSlots: ground.maxBookingSlots || 6,
        bookingCutoffMinutes: cutoffMinutes,
        minPricePaise,
        maxPricePaise,
        nextAvailableSlot,
        slots: slotItems,
      });
    }

    const response: DayAvailabilityResponseDto = {
      venueId: venue.id,
      date: dateStr,
      timezone,
      grounds: groundsResponse,
    };

    // Cache only if clean of user-specific holds and user not authenticated
    if (!containsHeldByYou && !currentUserId) {
      await this.redisService.set(cacheKey, JSON.stringify(response), this.STAMPEDE_TTL_SECONDS);
    }

    return response;
  }

  /**
   * Compact date-picker range calendar: per date, per ground, count of available slots & from price.
   * Max 14 days. Cached for 10s.
   */
  async getVenueRangeAvailability(
    venueIdInput: string,
    fromDateStr: string,
    toDateStr: string,
  ): Promise<RangeAvailabilityResponseDto> {
    const venueOid = new Types.ObjectId(venueIdInput);

    const venue = await this.venueModel
      .findById(venueOid, null, { bypassTenantGuard: true })
      .exec();

    if (!venue || venue.deletedAt || venue.status !== VenueStatus.LIVE) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Venue not found',
      });
    }

    const fromDate = parseISO(fromDateStr);
    const toDate = parseISO(toDateStr);
    const diff = differenceInCalendarDays(toDate, fromDate);

    if (diff < 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'to date must be greater than or equal to from date',
      });
    }
    if (diff > 14) {
      throw new BadRequestException({
        code: 'RANGE_EXCEEDS_LIMIT',
        message: 'Range calendar cannot exceed 14 days',
      });
    }

    const timezone = venue.timezone || DEFAULT_TIMEZONE;
    const cacheKey = `public:range:${venue.id}:${fromDateStr}:${toDateStr}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // ignore parse error
      }
    }

    const grounds = await this.groundModel
      .find({ venueId: venue._id, status: GroundStatus.ACTIVE, deletedAt: null }, null, {
        bypassTenantGuard: true,
      })
      .exec();

    const groundOids = grounds.map(g => g._id);
    const fromUtc = fromZonedTime(`${fromDateStr} 00:00:00`, timezone);
    const toUtc = fromZonedTime(`${toDateStr} 23:59:59.999`, timezone);

    const rangeResults = await this.publicSlotReader.findRangeAvailability(
      venue._id,
      groundOids,
      fromUtc,
      toUtc,
      timezone,
    );

    // Group by Date
    const daysMap = new Map<string, RangeDateSummaryDto>();
    let iterDate = new Date(fromDate);
    while (iterDate <= toDate) {
      const dStr = format(iterDate, 'yyyy-MM-dd');
      daysMap.set(dStr, {
        date: dStr,
        grounds: grounds.map(g => ({
          groundId: g.id,
          groundName: g.name,
          availableSlotsCount: 0,
          fromPricePaise: venue.minPricePaise || 100000,
        })),
      });
      iterDate = addDays(iterDate, 1);
    }

    for (const r of rangeResults) {
      const daySummary = daysMap.get(r.date);
      if (daySummary) {
        const groundEntry = daySummary.grounds.find(g => g.groundId === r.groundId);
        if (groundEntry) {
          groundEntry.availableSlotsCount = r.availableCount;
        }
      }
    }

    const response: RangeAvailabilityResponseDto = {
      venueId: venue.id,
      timezone,
      days: Array.from(daysMap.values()),
    };

    await this.redisService.set(cacheKey, JSON.stringify(response), this.STAMPEDE_TTL_SECONDS);
    return response;
  }

  /**
   * Average booked-slot ratio by hour for the last 60 days.
   * Cached for 6 hours.
   */
  async getPopularTimes(venueId: string) {
    const cacheKey = `public:populartimes:${venueId}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // ignore
      }
    }

    const result = await this.publicSlotReader.getPopularTimes(venueId);
    if (result) {
      await this.redisService.set(cacheKey, JSON.stringify(result), 6 * 3600); // 6 hours
    }
    return result;
  }
}
