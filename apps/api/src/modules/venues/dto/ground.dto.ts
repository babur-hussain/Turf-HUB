import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsEnum,
  IsNumber,
  IsBoolean,
  IsInt,
  Min,
  Max,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  GroundSlotDurationMinutes,
  SportType,
  GroundStatus,
  BlockRecurrenceType,
} from '@turfhub/shared';

export class SessionPackageDiscountDto {
  @ApiProperty({ example: 120, description: 'Session duration in minutes (e.g. 90, 120, 180)' })
  @IsInt()
  @Min(15)
  @Max(720)
  durationMinutes!: number;

  @ApiPropertyOptional({ example: '2 Hour Power Pack' })
  @IsString()
  @IsOptional()
  label?: string;

  @ApiPropertyOptional({ example: 500, description: 'Discount in integer basis points (500 = 5%)' })
  @IsInt()
  @Min(0)
  @Max(7000)
  @IsOptional()
  discountBps?: number;

  @ApiPropertyOptional({ example: 220000, description: 'Fixed package total in integer paise' })
  @IsInt()
  @Min(0)
  @IsOptional()
  fixedTotalPaise?: number;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class OperatingHourDto {
  @ApiProperty({ example: 0, description: 'Day of week: 0 = Sunday, 6 = Saturday' })
  @IsNumber()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @ApiProperty({ example: '06:00', description: 'Opening time in HH:mm format' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'open must be in HH:mm format' })
  open!: string;

  @ApiProperty({
    example: '02:00',
    description: 'Closing time in HH:mm format (overnight supported)',
  })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'close must be in HH:mm format' })
  close!: string;
}

export class CreateGroundDto {
  @ApiProperty({ example: 'Ground Alpha' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: SportType, example: SportType.FOOTBALL })
  @IsEnum(SportType)
  sport!: SportType;

  @ApiProperty({ example: '7-a-side' })
  @IsString()
  @IsNotEmpty()
  sizeLabel!: string;

  @ApiProperty({ example: 'FIFA Pro Synthetic' })
  @IsString()
  @IsNotEmpty()
  surface!: string;

  @ApiPropertyOptional({ example: 14, default: 10 })
  @IsNumber()
  @IsOptional()
  capacity?: number;

  @ApiProperty({ example: 60, minimum: 15, maximum: 480 })
  @IsInt()
  @Min(15)
  @Max(480)
  slotDurationMinutes!: GroundSlotDurationMinutes;

  @ApiPropertyOptional({
    type: [Number],
    example: [60, 90, 120, 180],
    description: 'Allowed custom session durations in minutes (multiples of slotDurationMinutes)',
  })
  @IsArray()
  @IsInt({ each: true })
  @Min(15, { each: true })
  @Max(720, { each: true })
  @IsOptional()
  allowedSessionDurations?: number[];

  @ApiPropertyOptional({ type: [SessionPackageDiscountDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionPackageDiscountDto)
  @IsOptional()
  sessionPackageDiscounts?: SessionPackageDiscountDto[];

  @ApiProperty({ type: [OperatingHourDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OperatingHourDto)
  operatingHours!: OperatingHourDto[];

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  minBookingSlots?: number;

  @ApiPropertyOptional({ example: 4, default: 4 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  maxBookingSlots?: number;

  @ApiPropertyOptional({ example: 30, default: 14 })
  @IsNumber()
  @Min(1)
  @Max(180)
  @IsOptional()
  advanceBookingDays?: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 30, default: 30 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  bookingCutoffMinutes?: number;

  @ApiPropertyOptional({ enum: GroundStatus, default: GroundStatus.ACTIVE })
  @IsEnum(GroundStatus)
  @IsOptional()
  status?: GroundStatus;
}

export class UpdateGroundDto {
  @ApiPropertyOptional({ example: 'Ground Alpha' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: SportType })
  @IsEnum(SportType)
  @IsOptional()
  sport?: SportType;

  @ApiPropertyOptional({ example: '7-a-side' })
  @IsString()
  @IsOptional()
  sizeLabel?: string;

  @ApiPropertyOptional({ example: 'FIFA Pro Synthetic' })
  @IsString()
  @IsOptional()
  surface?: string;

  @ApiPropertyOptional({ example: 14 })
  @IsNumber()
  @IsOptional()
  capacity?: number;

  @ApiPropertyOptional({ example: 60, minimum: 15, maximum: 480 })
  @IsInt()
  @Min(15)
  @Max(480)
  @IsOptional()
  slotDurationMinutes?: GroundSlotDurationMinutes;

  @ApiPropertyOptional({
    example: true,
    description:
      'When true, automatically aligns base slot grid to the GCD of allowedSessionDurations if valid (>=15m)',
  })
  @IsBoolean()
  @IsOptional()
  autoAlignBaseGrid?: boolean;

  @ApiPropertyOptional({
    type: [Number],
    example: [60, 90, 120, 180],
  })
  @IsArray()
  @IsInt({ each: true })
  @Min(15, { each: true })
  @Max(720, { each: true })
  @IsOptional()
  allowedSessionDurations?: number[];

  @ApiPropertyOptional({ type: [SessionPackageDiscountDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionPackageDiscountDto)
  @IsOptional()
  sessionPackageDiscounts?: SessionPackageDiscountDto[];

  @ApiPropertyOptional({ type: [OperatingHourDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OperatingHourDto)
  @IsOptional()
  operatingHours?: OperatingHourDto[];

  @ApiPropertyOptional({ example: 1 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  minBookingSlots?: number;

  @ApiPropertyOptional({ example: 4 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  maxBookingSlots?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsNumber()
  @Min(1)
  @Max(180)
  @IsOptional()
  advanceBookingDays?: number;

  @ApiPropertyOptional({ example: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  bufferMinutes?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  bookingCutoffMinutes?: number;

  @ApiPropertyOptional({ enum: GroundStatus })
  @IsEnum(GroundStatus)
  @IsOptional()
  status?: GroundStatus;
}

export class BlockRecurrenceDto {
  @ApiProperty({ enum: BlockRecurrenceType, default: BlockRecurrenceType.NONE })
  @IsEnum(BlockRecurrenceType)
  type!: BlockRecurrenceType;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsString()
  @IsOptional()
  until?: string;
}

export class BlockSlotsDto {
  @ApiProperty({ example: '2026-12-01T10:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  from!: string;

  @ApiProperty({ example: '2026-12-01T14:00:00.000Z' })
  @IsString()
  @IsNotEmpty()
  to!: string;

  @ApiProperty({ example: 'Turf maintenance and grooming' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional({ type: BlockRecurrenceDto })
  @ValidateNested()
  @Type(() => BlockRecurrenceDto)
  @IsOptional()
  recurrence?: BlockRecurrenceDto;
}
