import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  calcPlatformFee,
  SlotStatus,
  VenueStatus,
  TenantStatus,
  DEFAULT_TIMEZONE,
} from '@turfhub/shared';
import { CancellationPolicy } from '../../venues/schemas/venue.schema';
import { Slot, SlotDocument } from '../schemas/slot.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { Tenant, TenantDocument } from '../../tenants/schemas/tenant.schema';
import { PricingRule, PricingRuleDocument } from '../../pricing/schemas/pricing-rule.schema';
import {
  AppliedPricingRuleTrace,
  PricingHelper,
  PricingResolutionContext,
} from '../../pricing/helpers/pricing.helper';
import { TenantReadinessService } from '../../tenants/services/tenant-readiness.service';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';

export type QuoteErrorCode =
  | 'SLOT_UNAVAILABLE'
  | 'NOT_CONTIGUOUS'
  | 'BELOW_MIN_SLOTS'
  | 'ABOVE_MAX_SLOTS'
  | 'TOO_SOON'
  | 'OUTSIDE_WINDOW'
  | 'VENUE_NOT_BOOKABLE';

export class BookingQuoteException extends BadRequestException {
  constructor(
    public readonly code: QuoteErrorCode,
    message: string,
    public readonly offendingSlotIds: string[] = [],
  ) {
    super({
      statusCode: 400,
      code,
      message,
      offendingSlotIds,
    });
  }
}

export interface SlotQuoteItem {
  slotId: string;
  startTime: Date;
  endTime: Date;
  pricePaise: number;
}

export interface PlayerBookingQuote {
  groundId: string;
  slots: SlotQuoteItem[];
  startTime: Date;
  endTime: Date;
  durationMinutes: number;
  perSlotPricePaise: number[];
  rawSlotSubtotalPaise: number;
  packageDiscountPaise: number;
  packageLabel?: string;
  subtotalPaise: number;
  totalPaise: number;
  cancellationPolicy: CancellationPolicy;
  validUntil: Date;
  pricingBreakdownSnapshot?: {
    baseSubtotalPaise: number;
    dynamicDeltaPaise: number;
    manualOverrideCount: number;
    packageDiscountPaise: number;
    appliedRules: AppliedPricingRuleTrace[];
  };
}

export interface OwnerBookingQuote extends PlayerBookingQuote {
  platformFeePaise: number;
  ownerAmountPaise: number;
  commissionBps: number;
}

export interface QuoteRequestParams {
  slotIds?: string[];
  date?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  durationMinutes?: number;
}

@Injectable()
export class BookingQuoteService {
  constructor(
    @InjectModel(Slot.name) private readonly slotModel: Model<SlotDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Tenant.name) private readonly tenantModel: Model<TenantDocument>,
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
    private readonly tenantReadinessService: TenantReadinessService,
    @Optional() private readonly adminSettingsService?: AdminSettingsService,
  ) {}

  /**
   * Generates a player-facing quote (no platform fee or commission exposed).
   */
  async quoteForPlayer(
    groundId: string | Types.ObjectId,
    params: QuoteRequestParams,
    userId?: string,
  ): Promise<PlayerBookingQuote> {
    const fullQuote = await this.computeQuote(groundId, params, userId);
    return {
      groundId: fullQuote.groundId,
      slots: fullQuote.slots,
      startTime: fullQuote.startTime,
      endTime: fullQuote.endTime,
      durationMinutes: fullQuote.durationMinutes,
      perSlotPricePaise: fullQuote.perSlotPricePaise,
      rawSlotSubtotalPaise: fullQuote.rawSlotSubtotalPaise,
      packageDiscountPaise: fullQuote.packageDiscountPaise,
      packageLabel: fullQuote.packageLabel,
      subtotalPaise: fullQuote.subtotalPaise,
      totalPaise: fullQuote.totalPaise,
      cancellationPolicy: fullQuote.cancellationPolicy,
      validUntil: fullQuote.validUntil,
      pricingBreakdownSnapshot: fullQuote.pricingBreakdownSnapshot,
    };
  }

  /**
   * Generates an owner-facing quote (includes fee breakdown and net settlement).
   */
  async quoteForOwner(
    groundId: string | Types.ObjectId,
    params: QuoteRequestParams,
    userId?: string,
  ): Promise<OwnerBookingQuote> {
    return this.computeQuote(groundId, params, userId);
  }

  /**
   * Pure domain calculation of booking quote.
   * Completely idempotent and without database side effects.
   */
  private async computeQuote(
    groundIdInput: string | Types.ObjectId,
    params: QuoteRequestParams,
    userId?: string,
  ): Promise<OwnerBookingQuote> {
    const groundOid = new Types.ObjectId(groundIdInput);

    // 1. Load Ground
    const ground = await this.groundModel
      .findById(groundOid, null, { bypassTenantGuard: true })
      .exec();
    if (!ground || ground.deletedAt) {
      throw new NotFoundException({
        code: 'GROUND_NOT_FOUND',
        message: 'Ground not found',
      });
    }

    // 2. Load Venue & Verify LIVE
    const venue = await this.venueModel
      .findById(ground.venueId, null, { bypassTenantGuard: true })
      .exec();
    if (!venue || venue.deletedAt || venue.status !== VenueStatus.LIVE) {
      throw new BookingQuoteException(
        'VENUE_NOT_BOOKABLE',
        'Venue is not currently active or live for booking.',
      );
    }

    // 3. Load Tenant & Verify ACTIVE and canAcceptBookings
    const tenant = await this.tenantModel
      .findById(ground.tenantId, null, { bypassTenantGuard: true })
      .exec();
    if (!tenant || tenant.deletedAt || tenant.status !== TenantStatus.ACTIVE) {
      throw new BookingQuoteException('VENUE_NOT_BOOKABLE', 'Tenant is suspended or not active.');
    }

    const canAccept = await this.tenantReadinessService.canAcceptBookings(tenant.id);
    if (!canAccept) {
      throw new BookingQuoteException(
        'VENUE_NOT_BOOKABLE',
        'Tenant is not currently ready to accept bookings.',
      );
    }

    // 4. Resolve Slots
    let requestedSlots: SlotDocument[] = [];
    const timezone = venue.timezone || DEFAULT_TIMEZONE;

    if (params.slotIds && params.slotIds.length > 0) {
      const oids = params.slotIds.map(id => new Types.ObjectId(id));
      requestedSlots = await this.slotModel
        .find(
          {
            _id: { $in: oids },
            groundId: ground._id,
          },
          null,
          { bypassTenantGuard: true },
        )
        .sort({ startTime: 1 })
        .exec();

      if (requestedSlots.length !== params.slotIds.length) {
        const foundIds = new Set(requestedSlots.map(s => s._id.toString()));
        const missingIds = params.slotIds.filter(id => !foundIds.has(id));
        throw new BookingQuoteException(
          'SLOT_UNAVAILABLE',
          'One or more requested slots do not exist or belong to another ground.',
          missingIds,
        );
      }
    } else if (params.date && params.startTime) {
      const duration = params.durationMinutes || ground.slotDurationMinutes || 60;
      const startUtc = fromZonedTime(`${params.date} ${params.startTime}:00`, timezone);
      const endUtc = new Date(startUtc.getTime() + duration * 60000);

      requestedSlots = await this.slotModel
        .find(
          {
            groundId: ground._id,
            startTime: { $gte: startUtc, $lt: endUtc },
          },
          null,
          { bypassTenantGuard: true },
        )
        .sort({ startTime: 1 })
        .exec();

      const totalFoundMinutes = requestedSlots.reduce(
        (acc, s) => acc + (s.endTime.getTime() - s.startTime.getTime()) / 60000,
        0,
      );

      if (requestedSlots.length === 0 || totalFoundMinutes < duration) {
        throw new BookingQuoteException(
          'SLOT_UNAVAILABLE',
          'No slots exist covering the requested date, time, and duration.',
        );
      }
    } else {
      throw new BookingQuoteException(
        'SLOT_UNAVAILABLE',
        'Either slotIds array or date + startTime must be provided.',
      );
    }

    // 5. Validate Slot Availability
    const now = new Date();
    const userOid = userId ? new Types.ObjectId(userId) : null;
    const unavailableSlotIds: string[] = [];

    for (const slot of requestedSlots) {
      const isAvailable = slot.status === SlotStatus.AVAILABLE;
      const isHeldByMe =
        slot.status === SlotStatus.HELD &&
        slot.heldUntil &&
        slot.heldUntil > now &&
        userOid &&
        slot.heldByUserId?.equals(userOid);
      const isExpiredHold =
        slot.status === SlotStatus.HELD && slot.heldUntil && slot.heldUntil <= now;

      if (!isAvailable && !isHeldByMe && !isExpiredHold) {
        unavailableSlotIds.push(slot._id.toString());
      }
    }

    if (unavailableSlotIds.length > 0) {
      throw new BookingQuoteException(
        'SLOT_UNAVAILABLE',
        `${unavailableSlotIds.length} slot(s) are already booked, blocked, or held by another user.`,
        unavailableSlotIds,
      );
    }

    const firstSlot = requestedSlots[0]!;
    const lastSlot = requestedSlots[requestedSlots.length - 1]!;

    // 6. Validate Booking Cutoff Window
    const cutoffMinutes = ground.bookingCutoffMinutes ?? 30;
    const cutoffTime = new Date(now.getTime() + cutoffMinutes * 60000);
    if (firstSlot.startTime < cutoffTime) {
      throw new BookingQuoteException(
        'TOO_SOON',
        `Slot starts sooner than the required ${cutoffMinutes}-minute booking cutoff window.`,
        [firstSlot._id.toString()],
      );
    }

    // 7. Validate Advance Booking Window
    const advanceDays = ground.advanceBookingDays ?? 14;
    const maxAdvanceTime = addDays(now, advanceDays);
    if (lastSlot.startTime > maxAdvanceTime) {
      throw new BookingQuoteException(
        'OUTSIDE_WINDOW',
        `Cannot book slots more than ${advanceDays} days in advance.`,
        [lastSlot._id.toString()],
      );
    }

    // 8. Validate Slot Contiguity
    for (let i = 0; i < requestedSlots.length - 1; i++) {
      const current = requestedSlots[i]!;
      const next = requestedSlots[i + 1]!;
      if (current.endTime.getTime() !== next.startTime.getTime()) {
        throw new BookingQuoteException(
          'NOT_CONTIGUOUS',
          'Selected slots must be contiguous without gaps.',
          [next._id.toString()],
        );
      }
    }

    // 9. Load active pricing rules & validate merged-block completeness + min/max slot limits
    const pricingRules = await this.pricingRuleModel
      .find(
        {
          groundId: ground._id,
          active: true,
        },
        null,
        { bypassTenantGuard: true },
      )
      .exec();

    const policy = this.adminSettingsService
      ? await this.adminSettingsService.getPricingPolicy().catch(() => undefined)
      : undefined;

    const weekendDays: number[] = (venue as any).weekendDays || [0, 6];
    let mergedMaxSlots = 0;

    if (pricingRules.some(r => Boolean((r as any).mergeSlots))) {
      const windowFrom = new Date(firstSlot.startTime.getTime() - 12 * 3600000);
      const windowTo = new Date(lastSlot.endTime.getTime() + 12 * 3600000);
      const nearbySlots = await this.slotModel
        .find(
          {
            groundId: ground._id,
            startTime: { $gte: windowFrom, $lte: windowTo },
          },
          null,
          { bypassTenantGuard: true },
        )
        .sort({ startTime: 1 })
        .exec();

      const nearbyDetails = PricingHelper.resolveBatchDetailedPrices(
        nearbySlots,
        pricingRules,
        timezone,
        weekendDays,
        {
          now,
          dynamicPricingEnabled: policy?.dynamicPricingEnabled,
          minPricePaise: policy?.minSlotPricePaise,
          maxPricePaise: policy?.maxSlotPricePaise,
          maxSurgeBps: policy?.maxSurgeBps,
          maxDiscountBps: policy?.maxDiscountBps,
        },
      );

      const requestedIdSet = new Set(requestedSlots.map(s => s._id.toString()));
      const groupMembersMap = new Map<
        string,
        {
          ids: string[];
          label: string;
          startTime: string;
          endTime: string;
          durationMinutes: number;
        }
      >();

      nearbySlots.forEach((s, idx) => {
        const mb = nearbyDetails[idx]?.mergedBlock;
        if (!mb) return;
        const existing = groupMembersMap.get(mb.groupKey) || {
          ids: [],
          label: mb.name,
          startTime: mb.startTime,
          endTime: mb.endTime,
          durationMinutes: mb.durationMinutes,
        };
        existing.ids.push(s._id.toString());
        groupMembersMap.set(mb.groupKey, existing);
      });

      for (const group of groupMembersMap.values()) {
        const touchesGroup = group.ids.some(id => requestedIdSet.has(id));
        if (!touchesGroup) continue;
        mergedMaxSlots = Math.max(mergedMaxSlots, group.ids.length);
        const missingIds = group.ids.filter(id => !requestedIdSet.has(id));
        if (missingIds.length > 0) {
          throw new BookingQuoteException(
            'SLOT_UNAVAILABLE',
            `Time window ${group.startTime}–${group.endTime} is a merged ${group.durationMinutes}-minute session (${group.label}) and must be booked together.`,
            missingIds,
          );
        }
      }
    }

    const minSlots = ground.minBookingSlots ?? 1;
    const baseDuration = ground.slotDurationMinutes || 60;
    const maxSessionSlots = (ground.allowedSessionDurations || []).reduce(
      (maxS, d) => Math.max(maxS, Math.ceil(d / baseDuration)),
      1,
    );
    const maxSlots = Math.max(ground.maxBookingSlots ?? 4, maxSessionSlots, mergedMaxSlots);
    if (requestedSlots.length < minSlots) {
      throw new BookingQuoteException(
        'BELOW_MIN_SLOTS',
        `Minimum booking is ${minSlots} slot(s). You selected ${requestedSlots.length}.`,
        requestedSlots.map(s => s._id.toString()),
      );
    }
    if (requestedSlots.length > maxSlots) {
      throw new BookingQuoteException(
        'ABOVE_MAX_SLOTS',
        `Maximum booking is ${maxSlots} slot(s). You selected ${requestedSlots.length}.`,
        requestedSlots.map(s => s._id.toString()),
      );
    }

    // 10. Batch Price Resolution + Occupancy + Session Package Pricing

    const occupancyPctByDate = new Map<string, number>();
    const hasOccupancyRules = pricingRules.some(
      r => (r as any).occupancyThresholdPct !== undefined && (r as any).occupancyThresholdPct > 0,
    );
    if (hasOccupancyRules) {
      const uniqueDates = Array.from(
        new Set(
          requestedSlots.map(s =>
            format(toZonedTime(s.startTime, timezone), 'yyyy-MM-dd', { timeZone: timezone }),
          ),
        ),
      );
      for (const dStr of uniqueDates) {
        const dayStart = fromZonedTime(`${dStr} 00:00:00`, timezone);
        const dayEnd = fromZonedTime(`${dStr} 23:59:59.999`, timezone);
        const daySlots = await this.slotModel
          .find(
            {
              groundId: ground._id,
              startTime: { $gte: dayStart, $lte: dayEnd },
            },
            { status: 1, heldUntil: 1 },
            { bypassTenantGuard: true },
          )
          .lean()
          .exec();
        const busyCount = daySlots.filter(
          ds =>
            ds.status === SlotStatus.BOOKED ||
            (ds.status === SlotStatus.HELD && ds.heldUntil && ds.heldUntil > now),
        ).length;
        const pct = daySlots.length > 0 ? Math.round((busyCount * 100) / daySlots.length) : 0;
        occupancyPctByDate.set(dStr, pct);
      }
    }

    const pricingContext: PricingResolutionContext = {
      now,
      occupancyPctByDate,
      dynamicPricingEnabled: policy?.dynamicPricingEnabled,
      minPricePaise: policy?.minSlotPricePaise,
      maxPricePaise: policy?.maxSlotPricePaise,
      maxSurgeBps: policy?.maxSurgeBps,
      maxDiscountBps: policy?.maxDiscountBps,
    };

    const perSlotDetails = PricingHelper.resolveBatchDetailedPrices(
      requestedSlots,
      pricingRules,
      timezone,
      weekendDays,
      pricingContext,
    );
    const perSlotPricePaise = perSlotDetails.map(d => d.finalPricePaise);
    const totalDurationMinutes = Math.round(
      (lastSlot.endTime.getTime() - firstSlot.startTime.getTime()) / 60000,
    );

    const packageResolution = PricingHelper.resolveSessionPackageSummary(
      perSlotDetails,
      totalDurationMinutes,
      ground.sessionPackageDiscounts,
      { minPricePaise: policy?.minSlotPricePaise },
    );

    const subtotalPaise = packageResolution.finalSubtotalPaise;
    const totalPaise = subtotalPaise; // Player pays total
    const commissionBps = tenant.commissionBps ?? 250;
    const platformFeePaise = calcPlatformFee(totalPaise, commissionBps);
    const ownerAmountPaise = totalPaise - platformFeePaise;

    const baseSubtotalPaise = perSlotDetails.reduce((sum, d) => sum + d.basePricePaise, 0);
    const dynamicDeltaPaise = perSlotDetails.reduce((sum, d) => sum + d.dynamicDeltaPaise, 0);
    const manualOverrideCount = perSlotDetails.filter(d => d.hasManualOverride).length;
    const appliedRulesMap = new Map<string, AppliedPricingRuleTrace>();
    for (const d of perSlotDetails) {
      for (const r of d.appliedRules) {
        const key = r.ruleId || `${r.name}:${r.ruleKind}`;
        if (!appliedRulesMap.has(key)) {
          appliedRulesMap.set(key, { ...r });
        }
      }
    }

    // 11. Quote Validity
    // If slots are held by this user, validUntil is the earliest heldUntil.
    // Otherwise, 10-minute validity quote window.
    let validUntil = new Date(now.getTime() + 10 * 60 * 1000);
    const userHeldSlots = requestedSlots.filter(s => s.status === SlotStatus.HELD && s.heldUntil);
    if (userHeldSlots.length > 0) {
      const minHold = new Date(Math.min(...userHeldSlots.map(s => s.heldUntil!.getTime())));
      if (minHold < validUntil) {
        validUntil = minHold;
      }
    }

    const slotItems: SlotQuoteItem[] = requestedSlots.map((s, idx) => ({
      slotId: s._id.toString(),
      startTime: s.startTime,
      endTime: s.endTime,
      pricePaise: perSlotPricePaise[idx]!,
    }));

    return {
      groundId: ground.id,
      slots: slotItems,
      startTime: firstSlot.startTime,
      endTime: lastSlot.endTime,
      durationMinutes: totalDurationMinutes,
      perSlotPricePaise,
      rawSlotSubtotalPaise: packageResolution.rawSlotSubtotalPaise,
      packageDiscountPaise: packageResolution.packageDiscountPaise,
      packageLabel: packageResolution.packageLabel,
      subtotalPaise,
      totalPaise,
      cancellationPolicy: venue.cancellationPolicy,
      validUntil,
      pricingBreakdownSnapshot: {
        baseSubtotalPaise,
        dynamicDeltaPaise,
        manualOverrideCount,
        packageDiscountPaise: packageResolution.packageDiscountPaise,
        appliedRules: Array.from(appliedRulesMap.values()),
      },
      platformFeePaise,
      ownerAmountPaise,
      commissionBps,
    };
  }
}
