import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import {
  DayType,
  DEFAULT_TIMEZONE,
  OverrideDurationMode,
  PricingAdjustmentMode,
  PricingRuleKind,
  PricingStackMode,
} from '@turfhub/shared';
import { PricingRule, PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { Ground, GroundDocument, SessionPackageDiscount } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';

export function matchesTimeWindow(timeStr: string, startTime: string, endTime: string): boolean {
  if (endTime <= startTime) {
    // Overnight window (e.g. 18:00 to 02:00)
    return timeStr >= startTime || timeStr < endTime;
  }
  // Standard window (e.g. 06:00 to 18:00)
  return startTime <= timeStr && timeStr < endTime;
}

export interface AppliedPricingRuleTrace {
  ruleId?: string;
  name: string;
  ruleKind: PricingRuleKind;
  adjustmentMode: PricingAdjustmentMode;
  deltaPaise: number;
  resultingPricePaise: number;
  reason?: string;
  lockPrice?: boolean;
}

export interface MergedBlockGroupInfo {
  groupKey: string;
  ruleId?: string;
  name: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  slotCount: number;
  totalPricePaise: number;
  baseTotalPricePaise: number;
  isHead: boolean;
  positionIndex: number;
}

export interface ResolvedSlotPriceDetail {
  basePricePaise: number;
  finalPricePaise: number;
  isDynamic: boolean;
  dynamicDeltaPaise: number;
  hasManualOverride: boolean;
  isLockedOverride: boolean;
  overrideName?: string;
  mergedBlock?: MergedBlockGroupInfo;
  appliedRules: AppliedPricingRuleTrace[];
}

export interface PricingResolutionContext {
  now?: Date;
  occupancyPct?: number;
  occupancyPctByDate?: Map<string, number> | Record<string, number>;
  dynamicPricingEnabled?: boolean;
  minPricePaise?: number;
  maxPricePaise?: number;
  maxSurgeBps?: number;
  maxDiscountBps?: number;
}

export interface SessionPackageResolution {
  durationMinutes: number;
  slotCount: number;
  rawSlotSubtotalPaise: number;
  packageDiscountPaise: number;
  finalSubtotalPaise: number;
  packageLabel?: string;
  appliedPackage: boolean;
}

function getRuleIdString(rule: PricingRule | PricingRuleDocument): string | undefined {
  const anyRule = rule as any;
  if (anyRule._id) return String(anyRule._id);
  if (anyRule.id) return String(anyRule.id);
  return undefined;
}

function matchesScheduleAndConditions(
  rule: PricingRule | PricingRuleDocument,
  slotStart: Date,
  dateStr: string,
  timeStr: string,
  dayOfWeek: number,
  isWeekend: boolean,
  timezone: string,
  context?: PricingResolutionContext,
): boolean {
  if (!rule.active) return false;

  // Date bounds in venue timezone
  if (rule.validFrom && rule.validFrom > slotStart) {
    const fromDateStr = format(toZonedTime(rule.validFrom, timezone), 'yyyy-MM-dd', {
      timeZone: timezone,
    });
    if (fromDateStr > dateStr) {
      return false;
    }
    // If validFrom is later on the same date, allow full calendar day unless it has a non-midnight time
    if (fromDateStr === dateStr) {
      const fromTimeStr = format(toZonedTime(rule.validFrom, timezone), 'HH:mm', {
        timeZone: timezone,
      });
      if (fromTimeStr !== '00:00' && timeStr < fromTimeStr) {
        return false;
      }
    }
  }

  if (rule.validTo && rule.validTo < slotStart) {
    const toDateStr = format(toZonedTime(rule.validTo, timezone), 'yyyy-MM-dd', {
      timeZone: timezone,
    });
    // If validTo was stored as midnight YYYY-MM-DDT00:00:00, include slots on that end calendar date
    const toTimeStr = format(toZonedTime(rule.validTo, timezone), 'HH:mm', {
      timeZone: timezone,
    });
    if (toDateStr < dateStr) return false;
    if (toDateStr === dateStr && toTimeStr !== '00:00') {
      return false;
    }
  }

  // Time window check
  if (!matchesTimeWindow(timeStr, rule.startTime, rule.endTime)) {
    return false;
  }

  // Day-of-week & DayType check
  const daysOfWeek = (rule as any).daysOfWeek as number[] | undefined;
  if (Array.isArray(daysOfWeek) && daysOfWeek.length > 0 && !daysOfWeek.includes(dayOfWeek)) {
    return false;
  }

  if (rule.dayType === DayType.SPECIFIC_DATES) {
    if (!rule.dates?.length) return false;
    const matchesDate = rule.dates.some(d => {
      const dStr = format(toZonedTime(d, timezone), 'yyyy-MM-dd', { timeZone: timezone });
      return dStr === dateStr;
    });
    if (!matchesDate) return false;
  } else if (rule.dayType === DayType.WEEKEND && !isWeekend) {
    return false;
  } else if (rule.dayType === DayType.WEEKDAY && isWeekend) {
    return false;
  }

  // Real-time occupancy surge condition
  const threshold = (rule as any).occupancyThresholdPct as number | undefined;
  if (threshold !== undefined && threshold !== null && threshold > 0) {
    let occ: number | undefined;
    if (context?.occupancyPctByDate instanceof Map) {
      occ = context.occupancyPctByDate.get(dateStr);
    } else if (context?.occupancyPctByDate && typeof context.occupancyPctByDate === 'object') {
      occ = context.occupancyPctByDate[dateStr];
    }
    if (occ === undefined) {
      occ = context?.occupancyPct;
    }
    if (occ === undefined || occ < threshold) {
      return false;
    }
  }

  // Lead-time conditions (Early-bird / Last-minute)
  const minLead = (rule as any).minLeadMinutes as number | undefined;
  const maxLead = (rule as any).maxLeadMinutes as number | undefined;
  if ((minLead !== undefined && minLead !== null) || (maxLead !== undefined && maxLead !== null)) {
    const refNow = context?.now ?? new Date();
    const leadMinutes = Math.floor((slotStart.getTime() - refNow.getTime()) / 60000);
    if (minLead !== undefined && minLead !== null && leadMinutes < minLead) {
      return false;
    }
    if (maxLead !== undefined && maxLead !== null && (leadMinutes < 0 || leadMinutes > maxLead)) {
      return false;
    }
  }

  return true;
}

function getSpecificityScore(rule: PricingRule | PricingRuleDocument): number {
  let score = 0;
  if (rule.dayType === DayType.SPECIFIC_DATES) score += 400;
  else if ((rule as any).daysOfWeek?.length) score += 300;
  else if (rule.dayType === DayType.WEEKEND || rule.dayType === DayType.WEEKDAY) score += 200;
  else score += 100;

  // Temporary bounded overrides rank higher than permanent broad overrides when same priority
  if ((rule as any).overrideMode === OverrideDurationMode.TEMPORARY) {
    score += 50;
  }
  if ((rule as any).managedByRole === 'ADMIN') {
    score += 10;
  }
  return score;
}

function clampPaise(value: number, minPaise?: number, maxPaise?: number): number {
  let rounded = Math.round(value);
  if (minPaise !== undefined && rounded < minPaise) rounded = minPaise;
  if (maxPaise !== undefined && rounded > maxPaise) rounded = maxPaise;
  return Math.max(100, rounded); // Always keep strictly positive integer paise (>= ₹1)
}

function applyRuleAdjustment(
  currentPaise: number,
  rule: PricingRule | PricingRuleDocument,
): number {
  const mode =
    ((rule as any).adjustmentMode as PricingAdjustmentMode | undefined) ||
    PricingAdjustmentMode.FIXED_PAISE;

  if (mode === PricingAdjustmentMode.PERCENT_DELTA) {
    const bps = Math.round(Number((rule as any).adjustmentBps ?? 0));
    const delta = Math.round((currentPaise * bps) / 10000);
    return currentPaise + delta;
  }

  if (mode === PricingAdjustmentMode.FLAT_DELTA) {
    const flat = Math.round(Number((rule as any).adjustmentPaise ?? 0));
    return currentPaise + flat;
  }

  return Math.round(Number(rule.pricePaise ?? currentPaise));
}

@Injectable()
export class PricingHelper {
  constructor(
    @InjectModel(PricingRule.name) private readonly pricingRuleModel: Model<PricingRuleDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
  ) {}

  async resolveDetailedPrice(
    groundId: string | Types.ObjectId,
    slotStart: Date,
    tenantId?: string | Types.ObjectId,
    context?: PricingResolutionContext,
  ): Promise<ResolvedSlotPriceDetail> {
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
    };

    const effectiveTenantId = tenantId || (ground as any)?.tenantId || venue?.tenantId;
    if (effectiveTenantId) {
      filter.tenantId = new Types.ObjectId(effectiveTenantId);
    }

    const rules = await this.pricingRuleModel
      .find(filter, null, { bypassTenantGuard: true })
      .sort({ priority: -1, createdAt: -1 })
      .exec();

    return PricingHelper.resolveSlotPriceDetailed(slotStart, rules, timezone, weekendDays, context);
  }

  /**
   * Resolves the integer paise price for a single slot (backwards-compatible wrapper).
   */
  async resolvePrice(
    groundId: string | Types.ObjectId,
    slotStart: Date,
    tenantId?: string | Types.ObjectId,
    context?: PricingResolutionContext,
  ): Promise<number> {
    const detail = await this.resolveDetailedPrice(groundId, slotStart, tenantId, context);
    return detail.finalPricePaise;
  }

  /**
   * Internal single-slot resolution returning merged-rule metadata for batch grouping.
   */
  private static resolveSingleSlotInternal(
    slotStart: Date,
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
    context?: PricingResolutionContext,
  ): {
    detail: ResolvedSlotPriceDetail;
    dateStr: string;
    unmergedBasePaise: number;
    mergedSourceRule?: PricingRule | PricingRuleDocument;
  } {
    const zonedTime = toZonedTime(slotStart, timezone);
    const dateStr = format(zonedTime, 'yyyy-MM-dd', { timeZone: timezone });
    const timeStr = format(zonedTime, 'HH:mm', { timeZone: timezone });
    const dayOfWeek = zonedTime.getDay();
    const isWeekend = weekendDays.includes(dayOfWeek);

    const matching = rules.filter(r =>
      matchesScheduleAndConditions(
        r,
        slotStart,
        dateStr,
        timeStr,
        dayOfWeek,
        isWeekend,
        timezone,
        context,
      ),
    );

    const byPriorityAndCreated = (
      a: PricingRule | PricingRuleDocument,
      b: PricingRule | PricingRuleDocument,
    ) => {
      if ((b.priority ?? 0) !== (a.priority ?? 0)) return (b.priority ?? 0) - (a.priority ?? 0);
      const specDiff = getSpecificityScore(b) - getSpecificityScore(a);
      if (specDiff !== 0) return specDiff;
      const bCreated = (b as any).createdAt ? new Date((b as any).createdAt).getTime() : 0;
      const aCreated = (a as any).createdAt ? new Date((a as any).createdAt).getTime() : 0;
      return bCreated - aCreated;
    };

    const manualOverrides = matching
      .filter(r => (r as any).ruleKind === PricingRuleKind.MANUAL_OVERRIDE)
      .sort((a, b) => {
        const specDiff = getSpecificityScore(b) - getSpecificityScore(a);
        if (specDiff !== 0) return specDiff;
        return byPriorityAndCreated(a, b);
      });

    const baseRules = matching
      .filter(r => !(r as any).ruleKind || (r as any).ruleKind === PricingRuleKind.BASE)
      .sort(byPriorityAndCreated);

    const dynamicRules = matching
      .filter(r => (r as any).ruleKind === PricingRuleKind.DYNAMIC)
      .sort(byPriorityAndCreated);

    // Resolve underlying base rule using exact hierarchy: SPECIFIC_DATES > WEEKDAY/WEEKEND/daysOfWeek > ALL
    const pickBaseRule = (): (PricingRule | PricingRuleDocument) | undefined => {
      const specificDate = baseRules.find(r => r.dayType === DayType.SPECIFIC_DATES);
      if (specificDate) return specificDate;

      const explicitDays = baseRules.find(r => (r as any).daysOfWeek?.length);
      if (explicitDays) return explicitDays;

      const targetDayType = isWeekend ? DayType.WEEKEND : DayType.WEEKDAY;
      const dayTypeRule = baseRules.find(r => r.dayType === targetDayType);
      if (dayTypeRule) return dayTypeRule;

      return baseRules.find(r => r.dayType === DayType.ALL);
    };

    const winningBase = pickBaseRule();
    const winningOverride = manualOverrides[0];

    if (!winningBase && !winningOverride) {
      throw new Error(`No active pricing rule found at ${dateStr} ${timeStr} (${timezone}).`);
    }

    const appliedRules: AppliedPricingRuleTrace[] = [];

    let basePricePaise = winningBase
      ? Math.round(Number(winningBase.pricePaise))
      : Math.round(Number(winningOverride!.pricePaise || 0));

    if (winningBase) {
      appliedRules.push({
        ruleId: getRuleIdString(winningBase),
        name: winningBase.name,
        ruleKind: PricingRuleKind.BASE,
        adjustmentMode: PricingAdjustmentMode.FIXED_PAISE,
        deltaPaise: 0,
        resultingPricePaise: basePricePaise,
      });
    }

    let currentPricePaise = basePricePaise;
    let hasManualOverride = false;
    let isLockedOverride = false;
    let overrideName: string | undefined;

    const mergedSourceRule =
      winningOverride && Boolean((winningOverride as any).mergeSlots)
        ? winningOverride
        : !winningOverride && winningBase && Boolean((winningBase as any).mergeSlots)
          ? winningBase
          : undefined;

    if (winningOverride) {
      hasManualOverride = true;
      isLockedOverride = (winningOverride as any).lockPrice !== false;
      overrideName = winningOverride.name;

      const nextRaw = applyRuleAdjustment(currentPricePaise, winningOverride);
      const nextClamped = clampPaise(nextRaw, context?.minPricePaise, context?.maxPricePaise);
      const deltaPaise = nextClamped - currentPricePaise;
      const mode =
        ((winningOverride as any).adjustmentMode as PricingAdjustmentMode | undefined) ||
        PricingAdjustmentMode.FIXED_PAISE;

      currentPricePaise = nextClamped;
      if (!winningBase) {
        basePricePaise = nextClamped;
      }

      appliedRules.push({
        ruleId: getRuleIdString(winningOverride),
        name: winningOverride.name,
        ruleKind: PricingRuleKind.MANUAL_OVERRIDE,
        adjustmentMode: mode,
        deltaPaise,
        resultingPricePaise: currentPricePaise,
        reason: (winningOverride as any).reason,
        lockPrice: isLockedOverride,
      });

      if (isLockedOverride) {
        return {
          detail: {
            basePricePaise,
            finalPricePaise: currentPricePaise,
            isDynamic: false,
            dynamicDeltaPaise: currentPricePaise - basePricePaise,
            hasManualOverride: true,
            isLockedOverride: true,
            overrideName,
            appliedRules,
          },
          dateStr,
          unmergedBasePaise: basePricePaise,
          mergedSourceRule,
        };
      }
    }

    // Apply Smart Dynamic Modifiers (unless globally disabled via context or override locked)
    const dynamicEnabled = context?.dynamicPricingEnabled !== false;
    let appliedDynamicCount = 0;

    if (dynamicEnabled && dynamicRules.length > 0) {
      const referenceBase = currentPricePaise;
      const maxAllowedPaise =
        context?.maxSurgeBps !== undefined
          ? referenceBase + Math.round((referenceBase * context.maxSurgeBps) / 10000)
          : undefined;
      const minAllowedByDiscountPaise =
        context?.maxDiscountBps !== undefined
          ? referenceBase - Math.round((referenceBase * context.maxDiscountBps) / 10000)
          : undefined;

      for (const dyn of dynamicRules) {
        const nextRaw = applyRuleAdjustment(currentPricePaise, dyn);
        let nextBounded = nextRaw;
        if (maxAllowedPaise !== undefined && nextBounded > maxAllowedPaise) {
          nextBounded = maxAllowedPaise;
        }
        if (minAllowedByDiscountPaise !== undefined && nextBounded < minAllowedByDiscountPaise) {
          nextBounded = minAllowedByDiscountPaise;
        }
        nextBounded = clampPaise(nextBounded, context?.minPricePaise, context?.maxPricePaise);

        const deltaPaise = nextBounded - currentPricePaise;
        currentPricePaise = nextBounded;
        appliedDynamicCount += 1;

        appliedRules.push({
          ruleId: getRuleIdString(dyn),
          name: dyn.name,
          ruleKind: PricingRuleKind.DYNAMIC,
          adjustmentMode:
            ((dyn as any).adjustmentMode as PricingAdjustmentMode | undefined) ||
            PricingAdjustmentMode.FIXED_PAISE,
          deltaPaise,
          resultingPricePaise: currentPricePaise,
          reason: (dyn as any).reason,
        });

        if ((dyn as any).stackMode === PricingStackMode.EXCLUSIVE) {
          break;
        }
      }
    }

    const finalPricePaise = clampPaise(
      currentPricePaise,
      context?.minPricePaise,
      context?.maxPricePaise,
    );

    return {
      detail: {
        basePricePaise,
        finalPricePaise,
        isDynamic: appliedDynamicCount > 0 && finalPricePaise !== basePricePaise,
        dynamicDeltaPaise: finalPricePaise - basePricePaise,
        hasManualOverride,
        isLockedOverride,
        overrideName,
        appliedRules,
      },
      dateStr,
      unmergedBasePaise: basePricePaise,
      mergedSourceRule,
    };
  }

  /**
   * Pure in-memory smart price resolution for a single slot with full explanation trace.
   * Layered hierarchy:
   * 1. MANUAL_OVERRIDE (Permanent or Temporary N-day/date-range) — if locked, returns immediately.
   * 2. BASE rule (SPECIFIC_DATES > WEEKEND/WEEKDAY/daysOfWeek > ALL, priority desc, createdAt desc).
   * 3. DYNAMIC modifiers (Occupancy surge, Early-bird/Last-minute lead time, time/weekend/event adjustments).
   */
  static resolveSlotPriceDetailed(
    slotStart: Date,
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
    context?: PricingResolutionContext,
  ): ResolvedSlotPriceDetail {
    return PricingHelper.resolveSingleSlotInternal(slotStart, rules, timezone, weekendDays, context)
      .detail;
  }

  /**
   * Pure in-memory price resolution returning final integer paise.
   * Shared by resolvePrice and resolveBatchPrices for 100% equivalence.
   */
  static resolveSlotPriceInMemory(
    slotStart: Date,
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
    context?: PricingResolutionContext,
  ): number {
    return PricingHelper.resolveSlotPriceDetailed(slotStart, rules, timezone, weekendDays, context)
      .finalPricePaise;
  }

  /**
   * Resolves detailed prices for multiple slots in memory with ZERO N+1 queries.
   * Also distributes merged-session block prices evenly in integer paise across contiguous
   * slots governed by a `mergeSlots: true` rule.
   */
  static resolveBatchDetailedPrices(
    slots: { startTime: Date; endTime?: Date }[],
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
    context?: PricingResolutionContext,
  ): ResolvedSlotPriceDetail[] {
    const sortedRules = [...rules].sort((a, b) => {
      if ((b.priority ?? 0) !== (a.priority ?? 0)) return (b.priority ?? 0) - (a.priority ?? 0);
      const bCreated = (b as any).createdAt ? new Date((b as any).createdAt).getTime() : 0;
      const aCreated = (a as any).createdAt ? new Date((a as any).createdAt).getTime() : 0;
      return bCreated - aCreated;
    });

    const entries = slots.map(s =>
      PricingHelper.resolveSingleSlotInternal(
        s.startTime,
        sortedRules,
        timezone,
        weekendDays,
        context,
      ),
    );

    const timeWindowMinutes = (startHHmm: string, endHHmm: string): number => {
      const [sH, sM] = startHHmm.split(':').map(Number);
      const [eH, eM] = endHHmm.split(':').map(Number);
      const sMin = (sH || 0) * 60 + (sM || 0);
      let eMin = (eH || 0) * 60 + (eM || 0);
      if (eMin <= sMin) eMin += 1440;
      return Math.max(15, eMin - sMin);
    };

    let i = 0;
    while (i < entries.length) {
      const head = entries[i]!;
      const rule = head.mergedSourceRule;
      if (!rule) {
        i++;
        continue;
      }

      const ruleId = getRuleIdString(rule);
      const ruleKey = ruleId || `${rule.name}:${rule.startTime}-${rule.endTime}`;
      const groupIndices: number[] = [i];

      let j = i + 1;
      while (j < entries.length) {
        const nextEntry = entries[j]!;
        const nextRule = nextEntry.mergedSourceRule;
        if (!nextRule) break;
        const nextRuleKey =
          getRuleIdString(nextRule) || `${nextRule.name}:${nextRule.startTime}-${nextRule.endTime}`;
        if (nextRuleKey !== ruleKey) break;

        // Require exact contiguity when endTime is available (including overnight windows)
        const prevSlot = slots[j - 1];
        const curSlot = slots[j];
        if (prevSlot?.endTime && curSlot?.startTime) {
          if (new Date(prevSlot.endTime).getTime() !== new Date(curSlot.startTime).getTime()) {
            break;
          }
        } else if (nextEntry.dateStr !== head.dateStr) {
          break;
        }

        groupIndices.push(j);
        j++;
      }

      const slotCount = groupIndices.length;
      const baseTotalPricePaise = groupIndices.reduce(
        (sum, idx) => sum + entries[idx]!.unmergedBasePaise,
        0,
      );

      const mode =
        ((rule as any).adjustmentMode as PricingAdjustmentMode | undefined) ||
        PricingAdjustmentMode.FIXED_PAISE;
      let rawBlockTotal: number;
      if (mode === PricingAdjustmentMode.PERCENT_DELTA) {
        const bps = Math.round(Number((rule as any).adjustmentBps ?? 0));
        rawBlockTotal = baseTotalPricePaise + Math.round((baseTotalPricePaise * bps) / 10000);
      } else if (mode === PricingAdjustmentMode.FLAT_DELTA) {
        const flat = Math.round(Number((rule as any).adjustmentPaise ?? 0));
        rawBlockTotal = baseTotalPricePaise + flat;
      } else {
        rawBlockTotal = Math.round(Number(rule.pricePaise ?? baseTotalPricePaise));
      }

      const totalPricePaise = clampPaise(
        rawBlockTotal,
        context?.minPricePaise,
        context?.maxPricePaise ? context.maxPricePaise * slotCount : undefined,
      );

      const firstSlot = slots[groupIndices[0]!]!;
      const lastSlot = slots[groupIndices[slotCount - 1]!]!;
      const durationMinutes =
        firstSlot.startTime && lastSlot.endTime
          ? Math.max(
              15,
              Math.round(
                (new Date(lastSlot.endTime).getTime() - new Date(firstSlot.startTime).getTime()) /
                  60000,
              ),
            )
          : timeWindowMinutes(rule.startTime, rule.endTime);

      const baseShare = Math.floor(totalPricePaise / slotCount);
      const remainder = totalPricePaise % slotCount;
      const groupKey = `${ruleKey}::${head.dateStr}::${rule.startTime}-${rule.endTime}`;

      for (let pos = 0; pos < slotCount; pos++) {
        const idx = groupIndices[pos]!;
        const entry = entries[idx]!;
        const sharePaise = baseShare + (pos < remainder ? 1 : 0);
        const updatedRules = entry.detail.appliedRules.map((tr, rIdx) =>
          rIdx === entry.detail.appliedRules.length - 1
            ? { ...tr, resultingPricePaise: sharePaise }
            : tr,
        );

        entry.detail = {
          ...entry.detail,
          finalPricePaise: sharePaise,
          dynamicDeltaPaise: sharePaise - entry.detail.basePricePaise,
          mergedBlock: {
            groupKey,
            ruleId,
            name: rule.name,
            startTime: rule.startTime,
            endTime: rule.endTime,
            durationMinutes,
            slotCount,
            totalPricePaise,
            baseTotalPricePaise,
            isHead: pos === 0,
            positionIndex: pos,
          },
          appliedRules: updatedRules,
        };
      }

      i = j;
    }

    return entries.map(e => e.detail);
  }

  /**
   * Resolves prices for multiple slots in memory returning integer paise array.
   */
  static resolveBatchPrices(
    slots: { startTime: Date }[],
    rules: (PricingRule | PricingRuleDocument)[],
    timezone: string,
    weekendDays: number[] = [0, 6],
    context?: PricingResolutionContext,
  ): number[] {
    return PricingHelper.resolveBatchDetailedPrices(
      slots,
      rules,
      timezone,
      weekendDays,
      context,
    ).map(d => d.finalPricePaise);
  }

  /**
   * Applies custom multi-slot / session package pricing (e.g. 90m / 2h / 3h bundle rates)
   * using strictly integer paise math. Locked manual overrides are respected proportionally.
   */
  static resolveSessionPackageSummary(
    slotDetails: ResolvedSlotPriceDetail[],
    durationMinutes: number,
    packageDiscounts?: SessionPackageDiscount[],
    context?: { minPricePaise?: number },
  ): SessionPackageResolution {
    const rawSlotSubtotalPaise = slotDetails.reduce((sum, s) => sum + s.finalPricePaise, 0);
    const activePkg = (packageDiscounts || []).find(
      p => p.active !== false && p.durationMinutes === durationMinutes,
    );

    if (!activePkg || slotDetails.length === 0) {
      return {
        durationMinutes,
        slotCount: slotDetails.length,
        rawSlotSubtotalPaise,
        packageDiscountPaise: 0,
        finalSubtotalPaise: rawSlotSubtotalPaise,
        appliedPackage: false,
      };
    }

    const hasLockedSlots = slotDetails.some(d => d.isLockedOverride);
    const minTotalFloor = (context?.minPricePaise ?? 100) * slotDetails.length;

    let finalSubtotalPaise = rawSlotSubtotalPaise;
    let packageDiscountPaise = 0;

    if (!hasLockedSlots) {
      if (activePkg.fixedTotalPaise && activePkg.fixedTotalPaise > 0) {
        const clampedFixed = Math.max(minTotalFloor, Math.round(activePkg.fixedTotalPaise));
        packageDiscountPaise = Math.max(0, rawSlotSubtotalPaise - clampedFixed);
        finalSubtotalPaise = clampedFixed;
      } else if (activePkg.discountBps && activePkg.discountBps > 0) {
        const discount = Math.round((rawSlotSubtotalPaise * activePkg.discountBps) / 10000);
        finalSubtotalPaise = Math.max(minTotalFloor, rawSlotSubtotalPaise - discount);
        packageDiscountPaise = Math.max(0, rawSlotSubtotalPaise - finalSubtotalPaise);
      }
    }

    return {
      durationMinutes,
      slotCount: slotDetails.length,
      rawSlotSubtotalPaise,
      packageDiscountPaise,
      finalSubtotalPaise,
      packageLabel: activePkg.label,
      appliedPackage: packageDiscountPaise > 0 || (activePkg.fixedTotalPaise ?? 0) > 0,
    };
  }
}
