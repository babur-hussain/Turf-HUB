import { BadRequestException } from '@nestjs/common';
import { addDays, format as formatDate } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  DayType,
  DEFAULT_TIMEZONE,
  OverrideDurationMode,
  PricingAdjustmentMode,
  PricingRuleKind,
  PricingStackMode,
} from '@turfhub/shared';
import { GroundDocument } from '../../venues/schemas/ground.schema';
import { PricingRuleDocument } from '../schemas/pricing-rule.schema';
import { PricingHelper, PricingResolutionContext } from './pricing.helper';

export interface RulePolicyBounds {
  minSlotPricePaise: number;
  maxSlotPricePaise: number;
  maxSurgeBps?: number;
  maxDiscountBps?: number;
  dynamicPricingEnabled?: boolean;
}

export interface NormalizedPricingRuleInput {
  name: string;
  ruleKind?: PricingRuleKind;
  adjustmentMode?: PricingAdjustmentMode;
  dayType: DayType;
  daysOfWeek?: number[];
  dates?: Date[];
  startTime: string;
  endTime: string;
  pricePaise?: number;
  adjustmentBps?: number;
  adjustmentPaise?: number;
  stackMode?: PricingStackMode;
  priority?: number;
  occupancyThresholdPct?: number;
  minLeadMinutes?: number;
  maxLeadMinutes?: number;
  overrideMode?: OverrideDurationMode;
  overrideDays?: number;
  lockPrice?: boolean;
  mergeSlots?: boolean;
  reason?: string;
  validFrom?: Date;
  validTo?: Date;
  active?: boolean;
}

export interface ManualOverrideBuilderInput {
  name: string;
  timeWindows: Array<{ startTime: string; endTime: string }>;
  overrideMode: OverrideDurationMode;
  startDate?: string;
  durationDays?: number;
  endDate?: string;
  specificDates?: string[];
  dayType?: DayType;
  daysOfWeek?: number[];
  adjustmentMode?: PricingAdjustmentMode;
  pricePaise?: number;
  adjustmentBps?: number;
  adjustmentPaise?: number;
  priority?: number;
  lockPrice?: boolean;
  mergeSlots?: boolean;
  reason?: string;
}

/**
 * Validates adjustment fields and bounds using integer paise and basis-point checks.
 */
export function validateRuleFieldsAgainstBounds(
  input: Partial<NormalizedPricingRuleInput>,
  bounds: RulePolicyBounds,
): void {
  const mode = input.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE;

  if (mode === PricingAdjustmentMode.FIXED_PAISE) {
    if (input.pricePaise === undefined || input.pricePaise === null) {
      throw new BadRequestException({
        code: 'PRICE_REQUIRED',
        message: 'pricePaise is required when adjustmentMode is FIXED_PAISE',
      });
    }
    if (!Number.isInteger(input.pricePaise)) {
      throw new BadRequestException({
        code: 'PRICE_MUST_BE_INTEGER_PAISE',
        message: 'pricePaise must be an integer number of paise.',
      });
    }
    if (
      input.pricePaise < bounds.minSlotPricePaise ||
      input.pricePaise > bounds.maxSlotPricePaise
    ) {
      throw new BadRequestException({
        code: 'PRICE_OUT_OF_BOUNDS',
        message: `Price must be between ${bounds.minSlotPricePaise} and ${bounds.maxSlotPricePaise} paise`,
      });
    }
  } else if (mode === PricingAdjustmentMode.PERCENT_DELTA) {
    if (input.adjustmentBps === undefined || !Number.isInteger(input.adjustmentBps)) {
      throw new BadRequestException({
        code: 'ADJUSTMENT_BPS_REQUIRED',
        message: 'Integer adjustmentBps is required for PERCENT_DELTA mode.',
      });
    }
    if (bounds.maxSurgeBps !== undefined && input.adjustmentBps > bounds.maxSurgeBps) {
      throw new BadRequestException({
        code: 'SURGE_EXCEEDS_POLICY_CAP',
        message: `Surge +${(input.adjustmentBps / 100).toFixed(1)}% exceeds platform cap of +${(bounds.maxSurgeBps / 100).toFixed(1)}%.`,
      });
    }
    if (bounds.maxDiscountBps !== undefined && input.adjustmentBps < -bounds.maxDiscountBps) {
      throw new BadRequestException({
        code: 'DISCOUNT_EXCEEDS_POLICY_CAP',
        message: `Discount exceeds platform cap of ${(bounds.maxDiscountBps / 100).toFixed(1)}%.`,
      });
    }
  } else if (mode === PricingAdjustmentMode.FLAT_DELTA) {
    if (input.adjustmentPaise === undefined || !Number.isInteger(input.adjustmentPaise)) {
      throw new BadRequestException({
        code: 'ADJUSTMENT_PAISE_REQUIRED',
        message: 'Integer adjustmentPaise is required for FLAT_DELTA mode.',
      });
    }
  }

  if (
    input.minLeadMinutes !== undefined &&
    input.maxLeadMinutes !== undefined &&
    input.minLeadMinutes > input.maxLeadMinutes
  ) {
    throw new BadRequestException({
      code: 'INVALID_LEAD_WINDOW',
      message: 'minLeadMinutes cannot be greater than maxLeadMinutes.',
    });
  }
}

/**
 * Expands a manual override request into timezone-accurate PricingRule payloads for each time window.
 */
export function buildManualOverrideRulePayloads(
  dto: ManualOverrideBuilderInput,
  timezone: string,
  managedByRole: 'ADMIN' | 'OWNER',
  createdByUserId: string,
  bounds: RulePolicyBounds,
): Array<
  Partial<NormalizedPricingRuleInput> & { managedByRole: 'ADMIN' | 'OWNER'; createdBy?: string }
> {
  if (!dto.timeWindows || dto.timeWindows.length === 0) {
    throw new BadRequestException({
      code: 'TIME_WINDOWS_REQUIRED',
      message: 'At least one time window is required for a manual slot override.',
    });
  }

  const adjustmentMode = dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE;
  validateRuleFieldsAgainstBounds(
    {
      adjustmentMode,
      pricePaise: dto.pricePaise,
      adjustmentBps: dto.adjustmentBps,
      adjustmentPaise: dto.adjustmentPaise,
    },
    bounds,
  );

  let validFrom: Date | undefined;
  let validTo: Date | undefined;
  let dayType = dto.dayType ?? DayType.ALL;
  let parsedDates: Date[] = [];
  let overrideDays: number | undefined;

  if (dto.overrideMode === OverrideDurationMode.TEMPORARY) {
    if (dto.specificDates && dto.specificDates.length > 0) {
      dayType = DayType.SPECIFIC_DATES;
      parsedDates = dto.specificDates.map(d =>
        fromZonedTime(`${d.slice(0, 10)} 12:00:00`, timezone),
      );
      overrideDays = parsedDates.length;
    } else {
      const todayZonedStr = format(toZonedTime(new Date(), timezone), 'yyyy-MM-dd', {
        timeZone: timezone,
      });
      const startDateStr = (dto.startDate || todayZonedStr).slice(0, 10);
      let endDateStr: string;

      if (dto.endDate) {
        endDateStr = dto.endDate.slice(0, 10);
        const diffMs =
          new Date(`${endDateStr}T00:00:00Z`).getTime() -
          new Date(`${startDateStr}T00:00:00Z`).getTime();
        overrideDays = Math.max(1, Math.round(diffMs / 86400000) + 1);
      } else {
        const span = Math.max(1, Math.min(365, dto.durationDays ?? 1));
        overrideDays = span;
        const startUtcMid = new Date(`${startDateStr}T00:00:00Z`);
        endDateStr = formatDate(addDays(startUtcMid, span - 1), 'yyyy-MM-dd');
      }

      if (endDateStr < startDateStr) {
        throw new BadRequestException({
          code: 'INVALID_OVERRIDE_DATE_RANGE',
          message: 'Override endDate must be on or after startDate.',
        });
      }

      validFrom = fromZonedTime(`${startDateStr} 00:00:00`, timezone);
      validTo = fromZonedTime(`${endDateStr} 23:59:59.999`, timezone);
    }
  }

  return dto.timeWindows.map(win => ({
    name: dto.name,
    ruleKind: PricingRuleKind.MANUAL_OVERRIDE,
    adjustmentMode,
    dayType,
    daysOfWeek: dto.daysOfWeek || [],
    dates: parsedDates,
    startTime: win.startTime,
    endTime: win.endTime,
    pricePaise: dto.pricePaise ?? 0,
    adjustmentBps: dto.adjustmentBps,
    adjustmentPaise: dto.adjustmentPaise,
    priority: dto.priority ?? 100,
    stackMode: PricingStackMode.EXCLUSIVE,
    overrideMode: dto.overrideMode,
    overrideDays,
    lockPrice: dto.lockPrice !== undefined ? dto.lockPrice : true,
    mergeSlots: Boolean(dto.mergeSlots),
    reason: dto.reason,
    validFrom,
    validTo,
    active: true,
    managedByRole,
    createdBy: createdByUserId,
  }));
}

/**
 * Generates an interactive multi-day pricing simulation grid in memory without N+1 queries.
 */
export function buildPricingSimulationGrid(params: {
  ground: GroundDocument;
  rules: PricingRuleDocument[];
  timezone?: string;
  weekendDays?: number[];
  fromDateStr: string;
  toDateStr: string;
  context?: PricingResolutionContext;
  sessionDurationMinutes?: number;
}) {
  const {
    ground,
    rules,
    timezone = DEFAULT_TIMEZONE,
    weekendDays = [0, 6],
    fromDateStr,
    toDateStr,
    context,
    sessionDurationMinutes,
  } = params;

  const from = new Date(`${fromDateStr.slice(0, 10)}T00:00:00Z`);
  const to = new Date(`${toDateStr.slice(0, 10)}T00:00:00Z`);

  const grid: Array<{
    date: string;
    dayName: string;
    slots: Array<{
      startTime: string;
      endTime: string;
      pricePaise: number;
      basePricePaise: number;
      isDynamic: boolean;
      dynamicDeltaPaise: number;
      hasManualOverride: boolean;
      isLockedOverride: boolean;
      overrideName?: string;
      mergedBlock?: ReturnType<
        typeof PricingHelper.resolveBatchDetailedPrices
      >[number]['mergedBlock'];
      appliedRules: ReturnType<typeof PricingHelper.resolveSlotPriceDetailed>['appliedRules'];
      sessionPreview?: ReturnType<typeof PricingHelper.resolveSessionPackageSummary>;
    }>;
  }> = [];

  const sortedRules = [...rules].sort((a, b) => {
    if ((b.priority ?? 0) !== (a.priority ?? 0)) return (b.priority ?? 0) - (a.priority ?? 0);
    const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    return bCreated - aCreated;
  });

  const dur = ground.slotDurationMinutes || 60;
  const current = new Date(from);
  let safetyCounter = 0;

  while (current <= to && safetyCounter < 45) {
    safetyCounter++;
    const dateStr = current.toISOString().slice(0, 10);
    const localMid = fromZonedTime(`${dateStr} 12:00:00`, timezone);
    const zonedDay = toZonedTime(localMid, timezone);
    const dayOfWeek = zonedDay.getDay();
    const dayName = format(zonedDay, 'EEE', { timeZone: timezone });
    const nextDateStr = format(addDays(localMid, 1), 'yyyy-MM-dd', { timeZone: timezone });

    const windows = ground.operatingHours.filter(h => h.dayOfWeek === dayOfWeek);
    const rawSlotInputs: Array<{
      startTime: string;
      endTime: string;
      utcStart: Date;
      utcEnd: Date;
    }> = [];

    for (const w of windows) {
      const [openH, openM] = w.open.split(':').map(Number);
      const [closeH, closeM] = w.close.split(':').map(Number);
      const openMin = (openH || 0) * 60 + (openM || 0);
      let closeMin = (closeH || 0) * 60 + (closeM || 0);
      if (closeMin <= openMin) closeMin += 24 * 60;

      let cur = openMin;
      while (cur + dur <= closeMin) {
        const sH = Math.floor((cur % 1440) / 60);
        const sM = cur % 60;
        const eH = Math.floor(((cur + dur) % 1440) / 60);
        const eM = (cur + dur) % 60;

        const sTime = `${String(sH).padStart(2, '0')}:${String(sM).padStart(2, '0')}`;
        const eTime = `${String(eH).padStart(2, '0')}:${String(eM).padStart(2, '0')}`;
        const slotDateStr = cur >= 1440 ? nextDateStr : dateStr;
        const utcStart = fromZonedTime(`${slotDateStr} ${sTime}:00`, timezone);
        const utcEnd = new Date(utcStart.getTime() + dur * 60000);

        rawSlotInputs.push({ startTime: sTime, endTime: eTime, utcStart, utcEnd });
        cur += dur;
      }
    }

    let daySlotDetails: ReturnType<typeof PricingHelper.resolveBatchDetailedPrices>;
    try {
      daySlotDetails = PricingHelper.resolveBatchDetailedPrices(
        rawSlotInputs.map(item => ({ startTime: item.utcStart, endTime: item.utcEnd })),
        sortedRules,
        timezone,
        weekendDays,
        context,
      );
    } catch {
      daySlotDetails = rawSlotInputs.map(() => ({
        basePricePaise: 0,
        finalPricePaise: 0,
        isDynamic: false,
        dynamicDeltaPaise: 0,
        hasManualOverride: false,
        isLockedOverride: false,
        appliedRules: [],
      }));
    }

    const slotsPerSession =
      sessionDurationMinutes && sessionDurationMinutes >= dur && sessionDurationMinutes % dur === 0
        ? sessionDurationMinutes / dur
        : undefined;

    const slots = rawSlotInputs.map((item, idx) => {
      const d = daySlotDetails[idx]!;
      let sessionPreview: ReturnType<typeof PricingHelper.resolveSessionPackageSummary> | undefined;
      if (slotsPerSession && idx + slotsPerSession <= daySlotDetails.length) {
        const slice = daySlotDetails.slice(idx, idx + slotsPerSession);
        if (slice.every(s => s.finalPricePaise > 0)) {
          sessionPreview = PricingHelper.resolveSessionPackageSummary(
            slice,
            sessionDurationMinutes!,
            ground.sessionPackageDiscounts,
            { minPricePaise: context?.minPricePaise },
          );
        }
      }

      return {
        startTime: item.startTime,
        endTime: item.endTime,
        pricePaise: d.finalPricePaise,
        basePricePaise: d.basePricePaise,
        isDynamic: d.isDynamic,
        dynamicDeltaPaise: d.dynamicDeltaPaise,
        hasManualOverride: d.hasManualOverride,
        isLockedOverride: d.isLockedOverride,
        overrideName: d.overrideName,
        ...(d.mergedBlock ? { mergedBlock: d.mergedBlock } : {}),
        appliedRules: d.appliedRules,
        ...(sessionPreview ? { sessionPreview } : {}),
      };
    });

    grid.push({ date: dateStr, dayName, slots });
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return grid;
}
