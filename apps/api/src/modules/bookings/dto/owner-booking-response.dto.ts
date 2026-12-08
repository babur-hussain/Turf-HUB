import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingStatus, BookingSource } from '@turfhub/shared';
import { CancellationPolicy } from '../../venues/schemas/venue.schema';

export class OwnerBookingPricingDto {
  @ApiProperty({ example: 200000 })
  subtotalPaise!: number;

  @ApiProperty({ example: 0 })
  discountPaise!: number;

  @ApiProperty({ example: 200000 })
  totalPaise!: number;

  @ApiProperty({ example: 5000 })
  platformFeePaise!: number;

  @ApiProperty({ example: 0 })
  gatewayFeePaise!: number;

  @ApiProperty({ example: 195000 })
  ownerAmountPaise!: number;

  @ApiProperty({ example: 250 })
  commissionBpsApplied!: number;
}

export class OwnerBookingResponseDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca' })
  id!: string;

  @ApiProperty({ example: 'TH-92K4MP' })
  bookingCode!: string;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.CONFIRMED })
  status!: BookingStatus;

  @ApiProperty({ enum: BookingSource, example: BookingSource.ONLINE })
  source!: BookingSource;

  @ApiProperty({ example: '60d0fe4f5311236168a109cb' })
  venueId!: string;

  @ApiProperty({ example: 'Turf Kings Arena' })
  venueName!: string;

  @ApiProperty({ example: '60d0fe4f5311236168a109cc' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch A - 5v5' })
  groundName!: string;

  @ApiProperty({ example: '60d0fe4f5311236168a109cd' })
  userId!: string;

  @ApiProperty({ example: '2026-12-01T12:00:00.000Z' })
  startTime!: Date;

  @ApiProperty({ example: '2026-12-01T13:00:00.000Z' })
  endTime!: Date;

  @ApiProperty({ type: [String] })
  slotIds!: string[];

  @ApiProperty({ example: { name: 'Rahul Sharma', phone: '+919876543210' } })
  customer!: {
    name: string;
    phone: string;
  };

  @ApiProperty({ type: OwnerBookingPricingDto })
  pricing!: OwnerBookingPricingDto;

  @ApiPropertyOptional()
  cancellationPolicySnapshot?: CancellationPolicy;

  @ApiPropertyOptional()
  cancellation?: {
    by: string;
    reason?: string;
    refundPaise: number;
    at: Date;
  };

  @ApiPropertyOptional()
  checkedInAt?: Date;

  @ApiPropertyOptional()
  checkedInBy?: {
    userId: string;
    name: string;
  };

  @ApiPropertyOptional()
  offlinePayment?: {
    mode: string;
    collectedAt: Date;
    collectedByUserId: string;
  };

  @ApiPropertyOptional({ example: 'Regular customer' })
  notes?: string;

  @ApiPropertyOptional({ example: 'FIRST50' })
  couponCode?: string;

  @ApiPropertyOptional({ example: 'Turf Kings XI' })
  teamName?: string;

  @ApiPropertyOptional({
    description: 'Equipment / add-on items included in this booking',
  })
  addOns?: Array<{
    id?: string;
    name: string;
    pricePaise: number;
    quantity: number;
  }>;

  @ApiPropertyOptional({
    description: 'Player squad roster attached to this booking',
  })
  players?: Array<{
    name: string;
    phone?: string;
    role?: string;
  }>;

  @ApiProperty()
  createdAt!: Date;
}
