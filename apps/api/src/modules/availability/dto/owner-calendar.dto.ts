import { IsString, IsNotEmpty, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SlotStatus } from '@turfhub/shared';

export class OwnerDayCalendarQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'Date in YYYY-MM-DD venue-local format' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date!: string;
}

export class OwnerCalendarQueryWithVenueDto extends OwnerDayCalendarQueryDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca', description: 'Venue ID' })
  @IsString()
  @IsNotEmpty()
  venueId!: string;
}

export class OwnerRangeQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'From date in YYYY-MM-DD format' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be in YYYY-MM-DD format' })
  from!: string;

  @ApiProperty({ example: '2026-12-31', description: 'To date in YYYY-MM-DD format (max 31 days)' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be in YYYY-MM-DD format' })
  to!: string;
}

export class OwnerSlotBookingSummaryDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca' })
  bookingId!: string;

  @ApiProperty({ example: 'TH-92K4MP' })
  bookingCode!: string;

  @ApiProperty({ example: 'Rahul Sharma' })
  customerName!: string;

  @ApiProperty({ example: '+919876543210' })
  customerPhone!: string;

  @ApiProperty({ example: 200000 })
  totalPaise!: number;

  @ApiProperty({ example: 'CONFIRMED' })
  status!: string;

  @ApiProperty({ example: 'ONLINE' })
  source!: string;
}

export class OwnerSlotDetailDto {
  @ApiProperty({ example: 'slot_1' })
  slotId!: string;

  @ApiProperty({ example: 'ground_1' })
  groundId!: string;

  @ApiProperty({ example: '2026-12-01T12:00:00.000Z' })
  startTime!: Date;

  @ApiProperty({ example: '2026-12-01T13:00:00.000Z' })
  endTime!: Date;

  @ApiProperty({ enum: SlotStatus, example: SlotStatus.BOOKED })
  state!: SlotStatus;

  @ApiPropertyOptional({ example: 'block_1' })
  blockId?: string | null;

  @ApiPropertyOptional({ example: 'Pitch renovation' })
  blockReason?: string | null;

  @ApiPropertyOptional({ example: 'booking_1' })
  bookingId?: string | null;

  @ApiPropertyOptional({ example: '2026-12-01T12:10:00.000Z' })
  heldUntil?: Date | null;

  @ApiPropertyOptional({
    type: OwnerSlotBookingSummaryDto,
    nullable: true,
  })
  bookingSummary?: OwnerSlotBookingSummaryDto | null;
}

export class OwnerGroundCalendarDto {
  @ApiProperty({ example: 'ground_1' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch Alpha' })
  groundName!: string;

  @ApiProperty({ type: [OwnerSlotDetailDto] })
  slots!: OwnerSlotDetailDto[];
}

export class OwnerVenueDayCalendarResponseDto {
  @ApiProperty({ example: 'venue_1' })
  venueId!: string;

  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ type: [OwnerGroundCalendarDto] })
  grounds!: OwnerGroundCalendarDto[];
}

export class OwnerDailyGroundSlotsDto {
  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ example: 75.5, description: 'Occupancy percentage (0 to 100)' })
  occupancyPercentage!: number;

  @ApiProperty({ example: 12 })
  totalSlots!: number;

  @ApiProperty({ example: 9 })
  bookedSlots!: number;

  @ApiProperty({ type: [OwnerSlotDetailDto] })
  slots!: OwnerSlotDetailDto[];
}

export class OwnerGroundRangeCalendarResponseDto {
  @ApiProperty({ example: 'ground_1' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch Alpha' })
  groundName!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ type: [OwnerDailyGroundSlotsDto] })
  days!: OwnerDailyGroundSlotsDto[];
}

export class HeatmapCellDto {
  @ApiProperty({ example: 0, description: '0 = Sunday, 6 = Saturday' })
  dayOfWeek!: number;

  @ApiProperty({ example: 19, description: 'Hour of day: 0 to 23' })
  hour!: number;

  @ApiProperty({ example: 0.85, description: 'Occupancy ratio between 0.0 and 1.0' })
  ratio!: number;
}

export class GroundOccupancySummaryDto {
  @ApiProperty({ example: 'ground_1' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch Alpha' })
  groundName!: string;

  @ApiProperty({ example: 240 })
  totalSlots!: number;

  @ApiProperty({ example: 180 })
  bookedSlots!: number;

  @ApiProperty({ example: 75.0 })
  occupancyPercentage!: number;
}

export class OwnerVenueOccupancyResponseDto {
  @ApiProperty({ example: 'venue_1' })
  venueId!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  timezone!: string;

  @ApiProperty({ example: 68.4 })
  overallOccupancyPercentage!: number;

  @ApiProperty({ example: 480 })
  totalOperatingSlots!: number;

  @ApiProperty({ example: 328 })
  totalBookedSlots!: number;

  @ApiProperty({ example: 20 })
  totalBlockedSlots!: number;

  @ApiProperty({ example: 132 })
  totalAvailableSlots!: number;

  @ApiProperty({ type: [GroundOccupancySummaryDto] })
  grounds!: GroundOccupancySummaryDto[];

  @ApiProperty({ type: [HeatmapCellDto] })
  heatmap!: HeatmapCellDto[];
}
