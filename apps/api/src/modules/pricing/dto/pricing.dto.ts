import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsEnum,
  IsNumber,
  IsInt,
  Min,
  Max,
  Matches,
  IsBoolean,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DayType,
  OverrideDurationMode,
  PricingAdjustmentMode,
  PricingRuleKind,
  PricingStackMode,
} from '@turfhub/shared';

export class CreatePricingRuleDto {
  @ApiProperty({ example: 'Prime Evening Peak' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ enum: PricingRuleKind, default: PricingRuleKind.BASE })
  @IsEnum(PricingRuleKind)
  @IsOptional()
  ruleKind?: PricingRuleKind;

  @ApiPropertyOptional({ enum: PricingAdjustmentMode, default: PricingAdjustmentMode.FIXED_PAISE })
  @IsEnum(PricingAdjustmentMode)
  @IsOptional()
  adjustmentMode?: PricingAdjustmentMode;

  @ApiProperty({ enum: DayType, example: DayType.ALL })
  @IsEnum(DayType)
  dayType!: DayType;

  @ApiPropertyOptional({ type: [Number], example: [5, 6, 0], description: '0=Sun..6=Sat' })
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  @IsOptional()
  daysOfWeek?: number[];

  @ApiPropertyOptional({ type: [String], example: ['2026-12-31'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  dates?: string[];

  @ApiProperty({ example: '18:00', description: 'Start time in HH:mm format' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  startTime!: string;

  @ApiProperty({ example: '02:00', description: 'End time in HH:mm format (overnight supported)' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be in HH:mm format' })
  endTime!: string;

  @ApiPropertyOptional({
    example: 150000,
    description: 'Price in integer paise when adjustmentMode is FIXED_PAISE',
  })
  @IsInt()
  @Min(0)
  @IsOptional()
  pricePaise?: number;

  @ApiPropertyOptional({
    example: 1500,
    description: 'Percentage delta in integer basis points (+1500 = +15%, -1000 = -10%)',
  })
  @IsInt()
  @Min(-9000)
  @Max(30000)
  @IsOptional()
  adjustmentBps?: number;

  @ApiPropertyOptional({
    example: 20000,
    description: 'Flat delta in integer paise (+20000 = +₹200, -10000 = -₹100)',
  })
  @IsInt()
  @Min(-500000)
  @Max(1000000)
  @IsOptional()
  adjustmentPaise?: number;

  @ApiPropertyOptional({ enum: PricingStackMode, default: PricingStackMode.STACK })
  @IsEnum(PricingStackMode)
  @IsOptional()
  stackMode?: PricingStackMode;

  @ApiPropertyOptional({ example: 1, default: 0 })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiPropertyOptional({ example: 70, description: 'Minimum occupancy % (0-100) to trigger surge' })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  occupancyThresholdPct?: number;

  @ApiPropertyOptional({ example: 10080, description: 'Early-bird min lead time in minutes' })
  @IsInt()
  @Min(0)
  @IsOptional()
  minLeadMinutes?: number;

  @ApiPropertyOptional({ example: 180, description: 'Last-minute max lead time in minutes' })
  @IsInt()
  @Min(0)
  @IsOptional()
  maxLeadMinutes?: number;

  @ApiPropertyOptional({ enum: OverrideDurationMode })
  @IsEnum(OverrideDurationMode)
  @IsOptional()
  overrideMode?: OverrideDurationMode;

  @ApiPropertyOptional({ example: 9, description: 'Temporary override span in calendar days' })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  overrideDays?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Lock manual override price against further dynamic surge/discounts',
  })
  @IsBoolean()
  @IsOptional()
  lockPrice?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'Merge all slots in [startTime, endTime] into a single bookable multi-slot session block',
  })
  @IsBoolean()
  @IsOptional()
  mergeSlots?: boolean;

  @ApiPropertyOptional({ example: 'Tournament Night Rate' })
  @IsString()
  @IsOptional()
  reason?: string;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsString()
  @IsOptional()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsString()
  @IsOptional()
  validTo?: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class UpdatePricingRuleDto {
  @ApiPropertyOptional({ example: 'Prime Evening Peak' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: PricingRuleKind })
  @IsEnum(PricingRuleKind)
  @IsOptional()
  ruleKind?: PricingRuleKind;

  @ApiPropertyOptional({ enum: PricingAdjustmentMode })
  @IsEnum(PricingAdjustmentMode)
  @IsOptional()
  adjustmentMode?: PricingAdjustmentMode;

  @ApiPropertyOptional({ enum: DayType })
  @IsEnum(DayType)
  @IsOptional()
  dayType?: DayType;

  @ApiPropertyOptional({ type: [Number] })
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  @IsOptional()
  daysOfWeek?: number[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  dates?: string[];

  @ApiPropertyOptional({ example: '18:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: '02:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be in HH:mm format' })
  @IsOptional()
  endTime?: string;

  @ApiPropertyOptional({ example: 180000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  pricePaise?: number;

  @ApiPropertyOptional({ example: 1500 })
  @IsInt()
  @Min(-9000)
  @Max(30000)
  @IsOptional()
  adjustmentBps?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsInt()
  @Min(-500000)
  @Max(1000000)
  @IsOptional()
  adjustmentPaise?: number;

  @ApiPropertyOptional({ enum: PricingStackMode })
  @IsEnum(PricingStackMode)
  @IsOptional()
  stackMode?: PricingStackMode;

  @ApiPropertyOptional({ example: 2 })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiPropertyOptional({ example: 70 })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  occupancyThresholdPct?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  minLeadMinutes?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @IsOptional()
  maxLeadMinutes?: number;

  @ApiPropertyOptional({ enum: OverrideDurationMode })
  @IsEnum(OverrideDurationMode)
  @IsOptional()
  overrideMode?: OverrideDurationMode;

  @ApiPropertyOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  overrideDays?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  lockPrice?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  mergeSlots?: boolean;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  reason?: string;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsString()
  @IsOptional()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsString()
  @IsOptional()
  validTo?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class TimeWindowDto {
  @ApiProperty({ example: '18:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  startTime!: string;

  @ApiProperty({ example: '20:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be in HH:mm format' })
  endTime!: string;
}

export class CreateManualOverrideDto {
  @ApiProperty({ example: '9-Day Navratri Floodlight Special' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ type: [TimeWindowDto], description: 'One or more time slot windows to override' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TimeWindowDto)
  timeWindows!: TimeWindowDto[];

  @ApiProperty({ enum: OverrideDurationMode, example: OverrideDurationMode.TEMPORARY })
  @IsEnum(OverrideDurationMode)
  overrideMode!: OverrideDurationMode;

  @ApiPropertyOptional({
    example: '2026-12-10',
    description: 'Start calendar date (YYYY-MM-DD in venue timezone) for TEMPORARY overrides',
  })
  @IsString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({
    example: 9,
    description: 'Number of days including startDate (e.g. 1, 2, 7, 9, or custom N days)',
  })
  @IsInt()
  @Min(1)
  @Max(365)
  @IsOptional()
  durationDays?: number;

  @ApiPropertyOptional({
    example: '2026-12-18',
    description:
      'Optional explicit end calendar date (YYYY-MM-DD); takes precedence over durationDays',
  })
  @IsString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional specific dates instead of contiguous range',
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  specificDates?: string[];

  @ApiPropertyOptional({ enum: DayType, default: DayType.ALL })
  @IsEnum(DayType)
  @IsOptional()
  dayType?: DayType;

  @ApiPropertyOptional({ type: [Number], example: [5, 6, 0] })
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  @IsOptional()
  daysOfWeek?: number[];

  @ApiPropertyOptional({ enum: PricingAdjustmentMode, default: PricingAdjustmentMode.FIXED_PAISE })
  @IsEnum(PricingAdjustmentMode)
  @IsOptional()
  adjustmentMode?: PricingAdjustmentMode;

  @ApiPropertyOptional({ example: 180000 })
  @IsInt()
  @Min(0)
  @IsOptional()
  pricePaise?: number;

  @ApiPropertyOptional({ example: 2000 })
  @IsInt()
  @Min(-9000)
  @Max(30000)
  @IsOptional()
  adjustmentBps?: number;

  @ApiPropertyOptional({ example: 30000 })
  @IsInt()
  @Min(-500000)
  @Max(1000000)
  @IsOptional()
  adjustmentPaise?: number;

  @ApiPropertyOptional({ default: 100 })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  lockPrice?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'Merge contiguous slots within each timeWindow into a single combined session block with combined pricing',
  })
  @IsBoolean()
  @IsOptional()
  mergeSlots?: boolean;

  @ApiPropertyOptional({ example: 'Tournament Night Rate' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class AdminCreateRulePayloadDto extends CreatePricingRuleDto {
  @ApiProperty({ type: [String], description: 'One or more ground IDs to apply this rule to' })
  @IsArray()
  @IsString({ each: true })
  groundIds!: string[];
}

export class AdminCreateManualOverrideDto extends CreateManualOverrideDto {
  @ApiProperty({ type: [String], description: 'One or more ground IDs to override' })
  @IsArray()
  @IsString({ each: true })
  groundIds!: string[];
}

export class AdminPricingPolicyPatchDto {
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  dynamicPricingEnabled?: boolean;

  @ApiPropertyOptional({ example: 10000 })
  @IsInt()
  @Min(100)
  @IsOptional()
  minSlotPricePaise?: number;

  @ApiPropertyOptional({ example: 5000000 })
  @IsInt()
  @Min(1000)
  @IsOptional()
  maxSlotPricePaise?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsInt()
  @Min(0)
  @Max(30000)
  @IsOptional()
  maxSurgeBps?: number;

  @ApiPropertyOptional({ example: 7000 })
  @IsInt()
  @Min(0)
  @Max(9000)
  @IsOptional()
  maxDiscountBps?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowOwnerDynamicRules?: boolean;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  allowOwnerManualOverrides?: boolean;

  @ApiPropertyOptional({ type: [Number], example: [60, 90, 120, 180] })
  @IsArray()
  @IsInt({ each: true })
  @Min(30, { each: true })
  @Max(720, { each: true })
  @IsOptional()
  defaultAllowedSessionDurations?: number[];
}

export class PricingPreviewQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @IsString()
  @IsNotEmpty()
  from!: string;

  @ApiProperty({ example: '2026-12-07' })
  @IsString()
  @IsNotEmpty()
  to!: string;

  @ApiPropertyOptional({
    example: 75,
    description: 'Simulated occupancy percentage (0-100) for previewing surge rules',
  })
  @IsOptional()
  simulatedOccupancyPct?: string;

  @ApiPropertyOptional({
    example: 120,
    description: 'Simulated session duration in minutes to preview package pricing',
  })
  @IsOptional()
  sessionDurationMinutes?: string;
}
