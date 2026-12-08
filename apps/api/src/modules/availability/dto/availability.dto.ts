import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsArray,
  IsNumber,
  Min,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SportType } from '@turfhub/shared';

export class DayAvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'Date in YYYY-MM-DD venue-local format' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;

  @ApiPropertyOptional({ enum: SportType, example: SportType.FOOTBALL })
  @IsEnum(SportType)
  @IsOptional()
  sport?: SportType;

  @ApiPropertyOptional({ example: '6b033f3f7d1f10dac751f46c' })
  @IsString()
  @IsOptional()
  groundId?: string;
}

export class RangeAvailabilityQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'From date in YYYY-MM-DD format' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be in YYYY-MM-DD format' })
  from!: string;

  @ApiProperty({ example: '2026-12-14', description: 'To date in YYYY-MM-DD format (max 14 days)' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be in YYYY-MM-DD format' })
  to!: string;
}

export class QuoteRequestDto {
  @ApiPropertyOptional({
    type: [String],
    example: ['6b033f3f7d1f10dac751f46c', '6b033f3f7d1f10dac751f46d'],
    description: 'Array of consecutive slot IDs',
  })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  slotIds?: string[];

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Date in YYYY-MM-DD format' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({ example: '18:00', description: 'Start time in HH:mm format' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: 60, description: 'Duration in minutes' })
  @IsNumber()
  @Min(30)
  @IsOptional()
  durationMinutes?: number;
}

export class SlotItemDto {
  @ApiProperty({ example: 'slot_1' })
  slotId!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['slot_1', 'slot_2', 'slot_3'],
    description: 'Underlying atomic slot IDs (contains multiple IDs for merged sessions)',
  })
  slotIds?: string[];

  @ApiProperty({ example: '2026-12-01T12:30:00.000Z' })
  startTime!: Date;

  @ApiProperty({ example: '2026-12-01T13:30:00.000Z' })
  endTime!: Date;

  @ApiPropertyOptional({
    example: 180,
    description: 'Total duration of this slot or merged session in minutes',
  })
  durationMinutes?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'True when the owner merged multiple contiguous base slots into one session',
  })
  isMergedSession?: boolean;

  @ApiPropertyOptional({
    example: 3,
    description: 'Number of underlying atomic slots combined into this merged session',
  })
  mergedSlotCount?: number;

  @ApiProperty({
    enum: ['AVAILABLE', 'BOOKED', 'HELD', 'UNAVAILABLE', 'PAST', 'TOO_SOON', 'HELD_BY_YOU'],
    example: 'AVAILABLE',
  })
  state!: 'AVAILABLE' | 'BOOKED' | 'HELD' | 'UNAVAILABLE' | 'PAST' | 'TOO_SOON' | 'HELD_BY_YOU';

  @ApiPropertyOptional({
    example: 'Already Booked',
    description: 'Reason why slot is not bookable',
  })
  reason?: string;

  @ApiProperty({ example: 120000, description: 'Price in integer paise' })
  pricePaise!: number;

  @ApiPropertyOptional({
    example: 100000,
    description: 'Underlying base rate in integer paise before dynamic modifiers',
  })
  basePricePaise?: number;

  @ApiPropertyOptional({ example: true })
  isDynamic?: boolean;

  @ApiPropertyOptional({ example: false })
  hasManualOverride?: boolean;

  @ApiPropertyOptional({ example: 'Peak Surge' })
  priceTag?: string;

  @ApiPropertyOptional({
    example: 540,
    description: 'Seconds remaining if held by authenticated user',
  })
  secondsLeft?: number;

  @ApiPropertyOptional({
    example: false,
    description: 'Whether authenticated user is subscribed to release alerts for this slot',
  })
  isWaitlisted?: boolean;
}

export class GroundAvailabilityDto {
  @ApiProperty({ example: 'ground_id' })
  id!: string;

  @ApiProperty({ example: 'Pitch Alpha' })
  name!: string;

  @ApiProperty({ enum: SportType, example: SportType.FOOTBALL })
  sport!: SportType;

  @ApiProperty({ example: '5-a-side' })
  sizeLabel!: string;

  @ApiProperty({ example: 60 })
  slotDurationMinutes!: number;

  @ApiPropertyOptional({
    type: [Number],
    example: [60, 90, 120, 180],
    description: 'Custom bookable session durations configured on this ground',
  })
  allowedSessionDurations?: number[];

  @ApiPropertyOptional({
    description: 'Multi-hour session package discounts or fixed bundle rates',
  })
  sessionPackageDiscounts?: Array<{
    durationMinutes: number;
    label?: string;
    discountBps?: number;
    fixedTotalPaise?: number;
    active?: boolean;
  }>;

  @ApiProperty({ example: 1 })
  minBookingSlots!: number;

  @ApiProperty({ example: 4 })
  maxBookingSlots!: number;

  @ApiProperty({ example: 30 })
  bookingCutoffMinutes!: number;

  @ApiProperty({ example: 120000 })
  minPricePaise!: number;

  @ApiProperty({ example: 160000 })
  maxPricePaise!: number;

  @ApiPropertyOptional({ example: '2026-12-01T18:00:00.000Z' })
  nextAvailableSlot?: Date | null;

  @ApiProperty({ type: [SlotItemDto] })
  slots!: SlotItemDto[];
}

export class DayAvailabilityResponseDto {
  @ApiProperty({ example: 'venue_id' })
  venueId!: string;

  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ type: [GroundAvailabilityDto] })
  grounds!: GroundAvailabilityDto[];
}

export class RangeGroundSummaryDto {
  @ApiProperty({ example: 'ground_id' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch Alpha' })
  groundName!: string;

  @ApiProperty({ example: 12 })
  availableSlotsCount!: number;

  @ApiProperty({ example: 120000 })
  fromPricePaise!: number;
}

export class RangeDateSummaryDto {
  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ type: [RangeGroundSummaryDto] })
  grounds!: RangeGroundSummaryDto[];
}

export class RangeAvailabilityResponseDto {
  @ApiProperty({ example: 'venue_id' })
  venueId!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ type: [RangeDateSummaryDto] })
  days!: RangeDateSummaryDto[];
}
