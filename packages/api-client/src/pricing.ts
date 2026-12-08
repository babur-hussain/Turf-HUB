import { ApiClient } from './client';
import { RequestOptions } from './types';

export type PricingRuleKindType = 'BASE' | 'DYNAMIC' | 'MANUAL_OVERRIDE';
export type PricingAdjustmentModeType = 'FIXED_PAISE' | 'PERCENT_DELTA' | 'FLAT_DELTA';
export type PricingStackModeType = 'EXCLUSIVE' | 'STACK';
export type OverrideDurationModeType = 'PERMANENT' | 'TEMPORARY';
export type DayTypeValue = 'ALL' | 'WEEKDAY' | 'WEEKEND' | 'SPECIFIC_DATES';

export interface SessionPackageDiscountConfig {
  durationMinutes: number;
  label?: string;
  discountBps?: number;
  fixedTotalPaise?: number;
  active?: boolean;
}

export interface GlobalPricingPolicyDto {
  dynamicPricingEnabled: boolean;
  minSlotPricePaise: number;
  maxSlotPricePaise: number;
  maxSurgeBps: number;
  maxDiscountBps: number;
  allowOwnerDynamicRules: boolean;
  allowOwnerManualOverrides: boolean;
  defaultAllowedSessionDurations: number[];
}

export interface PricingRuleDto {
  _id?: string;
  id?: string;
  tenantId: string;
  groundId: string;
  name: string;
  ruleKind?: PricingRuleKindType;
  adjustmentMode?: PricingAdjustmentModeType;
  stackMode?: PricingStackModeType;
  priority: number;
  dayType: DayTypeValue;
  daysOfWeek?: number[];
  dates?: string[];
  startTime: string;
  endTime: string;
  pricePaise: number;
  adjustmentBps?: number;
  adjustmentPaise?: number;
  occupancyThresholdPct?: number;
  minLeadMinutes?: number;
  maxLeadMinutes?: number;
  overrideMode?: OverrideDurationModeType;
  overrideDays?: number;
  lockPrice?: boolean;
  mergeSlots?: boolean;
  managedByRole?: 'ADMIN' | 'OWNER';
  reason?: string;
  validFrom?: string;
  validTo?: string;
  active: boolean;
  createdAt?: string;
}

export interface AdminPricingGroundSummary {
  id: string;
  name: string;
  sport: string;
  sizeLabel: string;
  status: string;
  slotDurationMinutes: number;
  allowedSessionDurations: number[];
  sessionPackageDiscounts: SessionPackageDiscountConfig[];
  operatingHours: Array<{ dayOfWeek: number; open: string; close: string }>;
  minBookingSlots: number;
  maxBookingSlots: number;
  counts: {
    total: number;
    base: number;
    dynamic: number;
    manualOverride: number;
  };
}

export interface AdminPricingVenueSummary {
  id: string;
  name: string;
  slug: string;
  city: string;
  timezone: string;
  status: string;
  minPricePaise: number;
  priceRange?: { minPaise: number; maxPaise: number };
  grounds: AdminPricingGroundSummary[];
}

export interface AppliedRuleTraceDto {
  ruleId?: string;
  name: string;
  ruleKind: PricingRuleKindType;
  adjustmentMode: PricingAdjustmentModeType;
  deltaPaise: number;
  resultingPricePaise: number;
  reason?: string;
  lockPrice?: boolean;
}

export interface PricingPreviewMergedBlockDto {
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

export interface PricingPreviewSlotDto {
  startTime: string;
  endTime: string;
  pricePaise: number;
  basePricePaise: number;
  isDynamic: boolean;
  dynamicDeltaPaise: number;
  hasManualOverride: boolean;
  isLockedOverride: boolean;
  overrideName?: string;
  mergedBlock?: PricingPreviewMergedBlockDto;
  appliedRules: AppliedRuleTraceDto[];
  sessionPreview?: {
    durationMinutes: number;
    slotCount: number;
    rawSlotSubtotalPaise: number;
    packageDiscountPaise: number;
    finalSubtotalPaise: number;
    packageLabel?: string;
    appliedPackage: boolean;
  };
}

export interface PricingPreviewResponseDto {
  groundId: string;
  slotDurationMinutes: number;
  allowedSessionDurations: number[];
  sessionPackageDiscounts: SessionPackageDiscountConfig[];
  from: string;
  to: string;
  grid: Array<{
    date: string;
    dayName: string;
    slots: PricingPreviewSlotDto[];
  }>;
}

export interface CreateRuleInput {
  name: string;
  ruleKind?: PricingRuleKindType;
  adjustmentMode?: PricingAdjustmentModeType;
  stackMode?: PricingStackModeType;
  dayType: DayTypeValue;
  daysOfWeek?: number[];
  dates?: string[];
  startTime: string;
  endTime: string;
  pricePaise?: number;
  adjustmentBps?: number;
  adjustmentPaise?: number;
  priority?: number;
  occupancyThresholdPct?: number;
  minLeadMinutes?: number;
  maxLeadMinutes?: number;
  overrideMode?: OverrideDurationModeType;
  overrideDays?: number;
  lockPrice?: boolean;
  mergeSlots?: boolean;
  reason?: string;
  validFrom?: string;
  validTo?: string;
  active?: boolean;
}

export interface ManualOverridePayload {
  name: string;
  timeWindows: Array<{ startTime: string; endTime: string }>;
  overrideMode: OverrideDurationModeType;
  startDate?: string;
  durationDays?: number;
  endDate?: string;
  specificDates?: string[];
  dayType?: DayTypeValue;
  daysOfWeek?: number[];
  adjustmentMode?: PricingAdjustmentModeType;
  pricePaise?: number;
  adjustmentBps?: number;
  adjustmentPaise?: number;
  priority?: number;
  lockPrice?: boolean;
  mergeSlots?: boolean;
  reason?: string;
}

export interface OwnerVenueItemDto {
  _id?: string;
  id?: string;
  name: string;
  slug: string;
  address?: { city?: string };
  timezone?: string;
  status: string;
  minPricePaise?: number;
  priceRange?: { minPaise: number; maxPaise: number };
}

export interface OwnerGroundItemDto {
  _id?: string;
  id?: string;
  name: string;
  sport: string;
  sizeLabel: string;
  status: string;
  slotDurationMinutes?: number;
  allowedSessionDurations?: number[];
  sessionPackageDiscounts?: SessionPackageDiscountConfig[];
  operatingHours?: Array<{ dayOfWeek: number; open: string; close: string }>;
  minBookingSlots?: number;
  maxBookingSlots?: number;
}

export function createPricingApi(client: ApiClient) {
  return {
    // Admin endpoints
    adminGetPolicy: (options?: RequestOptions) =>
      client.request<GlobalPricingPolicyDto>('/admin/pricing/policy', 'GET', undefined, options),
    adminUpdatePolicy: (
      payload: Partial<GlobalPricingPolicyDto>,
      reason?: string,
      options?: RequestOptions,
    ) =>
      client.request<GlobalPricingPolicyDto>(
        `/admin/pricing/policy${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`,
        'PATCH',
        payload,
        options,
      ),
    adminListVenues: (
      params?: { search?: string; status?: string; city?: string },
      options?: RequestOptions,
    ) =>
      client.request<{ total: number; venues: AdminPricingVenueSummary[] }>(
        '/admin/pricing/venues',
        'GET',
        undefined,
        { ...options, params },
      ),
    adminGetGroundWorkspace: (groundId: string, options?: RequestOptions) =>
      client.request<{
        venue: {
          id: string;
          name: string;
          city?: string;
          timezone: string;
          weekendDays: number[];
          status: string;
        } | null;
        ground: AdminPricingGroundSummary;
        policy: GlobalPricingPolicyDto;
        rules: PricingRuleDto[];
      }>(`/admin/pricing/grounds/${groundId}`, 'GET', undefined, options),
    adminCreateRules: (
      payload: CreateRuleInput & { groundIds: string[] },
      options?: RequestOptions,
    ) => client.request<PricingRuleDto[]>('/admin/pricing/rules', 'POST', payload, options),
    adminCreateOverrides: (
      payload: ManualOverridePayload & { groundIds: string[] },
      options?: RequestOptions,
    ) => client.request<PricingRuleDto[]>('/admin/pricing/overrides', 'POST', payload, options),
    adminUpdateRule: (
      ruleId: string,
      payload: Partial<CreateRuleInput>,
      options?: RequestOptions,
    ) =>
      client.request<PricingRuleDto>(`/admin/pricing/rules/${ruleId}`, 'PATCH', payload, options),
    adminDeleteRule: (ruleId: string, options?: RequestOptions) =>
      client.request<{ success: boolean }>(
        `/admin/pricing/rules/${ruleId}`,
        'DELETE',
        undefined,
        options,
      ),
    adminUpdateGroundDurations: (
      groundId: string,
      payload: {
        slotDurationMinutes?: number;
        autoAlignBaseGrid?: boolean;
        allowedSessionDurations?: number[];
        sessionPackageDiscounts?: SessionPackageDiscountConfig[];
        minBookingSlots?: number;
        maxBookingSlots?: number;
      },
      options?: RequestOptions,
    ) => client.request(`/admin/pricing/grounds/${groundId}/durations`, 'PATCH', payload, options),
    adminPreview: (
      groundId: string,
      params: {
        from: string;
        to: string;
        simulatedOccupancyPct?: number;
        sessionDurationMinutes?: number;
      },
      options?: RequestOptions,
    ) =>
      client.request<PricingPreviewResponseDto>(
        `/admin/pricing/grounds/${groundId}/preview`,
        'GET',
        undefined,
        { ...options, params },
      ),

    // Owner endpoints
    ownerListVenues: (options?: RequestOptions) =>
      client.request<OwnerVenueItemDto[]>('/owner/venues', 'GET', undefined, options),
    ownerListGrounds: (venueId: string, options?: RequestOptions) =>
      client.request<OwnerGroundItemDto[]>(
        `/owner/venues/${venueId}/grounds`,
        'GET',
        undefined,
        options,
      ),
    ownerUpdateGround: (
      groundId: string,
      payload: {
        slotDurationMinutes?: number;
        autoAlignBaseGrid?: boolean;
        allowedSessionDurations?: number[];
        sessionPackageDiscounts?: SessionPackageDiscountConfig[];
        minBookingSlots?: number;
        maxBookingSlots?: number;
      },
      options?: RequestOptions,
    ) => client.request(`/owner/grounds/${groundId}`, 'PATCH', payload, options),
    ownerGetRules: (groundId: string, options?: RequestOptions) =>
      client.request<PricingRuleDto[]>(
        `/owner/grounds/${groundId}/pricing-rules`,
        'GET',
        undefined,
        options,
      ),
    ownerCreateRule: (groundId: string, payload: CreateRuleInput, options?: RequestOptions) =>
      client.request<PricingRuleDto>(
        `/owner/grounds/${groundId}/pricing-rules`,
        'POST',
        payload,
        options,
      ),
    ownerCreateOverride: (
      groundId: string,
      payload: ManualOverridePayload,
      options?: RequestOptions,
    ) =>
      client.request<PricingRuleDto[]>(
        `/owner/grounds/${groundId}/manual-overrides`,
        'POST',
        payload,
        options,
      ),
    ownerUpdateRule: (
      ruleId: string,
      payload: Partial<CreateRuleInput>,
      options?: RequestOptions,
    ) =>
      client.request<PricingRuleDto>(`/owner/pricing-rules/${ruleId}`, 'PATCH', payload, options),
    ownerDeleteRule: (ruleId: string, options?: RequestOptions) =>
      client.request<{ success: boolean }>(
        `/owner/pricing-rules/${ruleId}`,
        'DELETE',
        undefined,
        options,
      ),
    ownerPreview: (
      groundId: string,
      params: {
        from: string;
        to: string;
        simulatedOccupancyPct?: number;
        sessionDurationMinutes?: number;
      },
      options?: RequestOptions,
    ) =>
      client.request<PricingPreviewResponseDto>(
        `/owner/grounds/${groundId}/pricing-preview`,
        'GET',
        undefined,
        { ...options, params },
      ),
  };
}
