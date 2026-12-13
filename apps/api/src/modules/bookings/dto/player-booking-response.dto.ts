import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingStatus } from '@turfhub/shared';
import { CancellationPolicy } from '../../venues/schemas/venue.schema';

export class PlayerBookingResponseDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca' })
  id!: string;

  @ApiProperty({ example: 'TH-92K4MP' })
  bookingCode!: string;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.CONFIRMED })
  status!: BookingStatus;

  @ApiProperty({ example: '60d0fe4f5311236168a109cb' })
  venueId!: string;

  @ApiProperty({ example: 'Turf Kings Arena' })
  venueName!: string;

  @ApiPropertyOptional({ example: 'turf-kings-arena-indiranagar' })
  venueSlug?: string;

  @ApiPropertyOptional({ example: 'Indiranagar, Bengaluru' })
  locality?: string;

  @ApiPropertyOptional({ example: 'rzp_live_1234567890' })
  razorpayKeyId?: string;

  @ApiPropertyOptional({ description: 'Signed HMAC checkout session token for pending bookings' })
  checkoutToken?: string;

  @ApiProperty({ example: '60d0fe4f5311236168a109cc' })
  groundId!: string;

  @ApiProperty({ example: 'Pitch A - 5v5' })
  groundName!: string;

  @ApiProperty({ example: 'FOOTBALL' })
  sport!: string;

  @ApiProperty({ example: '2026-12-01T12:00:00.000Z' })
  startTime!: Date;

  @ApiProperty({ example: '2026-12-01T13:00:00.000Z' })
  endTime!: Date;

  @ApiProperty({ type: [String], example: ['60d0fe4f5311236168a109cd'] })
  slotIds!: string[];

  @ApiProperty({
    example: { name: 'Rahul Sharma', phone: '+919876543210' },
  })
  customer!: {
    name: string;
    phone: string;
  };

  @ApiProperty({ example: 200000, description: 'Total price in integer paise' })
  totalPaise!: number;

  @ApiPropertyOptional({ example: '2026-12-01T12:10:00.000Z' })
  holdExpiresAt?: Date;

  @ApiPropertyOptional()
  cancellationPolicySnapshot?: CancellationPolicy;

  @ApiPropertyOptional()
  cancellation?: {
    by: string;
    reason?: string;
    refundPaise: number;
    at: Date;
  };

  @ApiPropertyOptional({ example: '2026-12-01T12:05:00.000Z' })
  checkedInAt?: Date;

  @ApiPropertyOptional()
  payment?: {
    paymentId?: string;
    orderId?: string;
    method?: string;
    status?: string;
    amountPaise?: number;
    capturedAt?: Date;
  };

  @ApiPropertyOptional()
  paymentMethod?: string;

  @ApiPropertyOptional({ example: 'order_DA2134x' })
  gatewayOrderId?: string;

  @ApiPropertyOptional({ example: 'MOCK', enum: ['RAZORPAY', 'MOCK'] })
  gateway?: string;

  @ApiPropertyOptional()
  pricing?: {
    subtotalPaise: number;
    discountPaise: number;
    totalPaise: number;
  };

  @ApiPropertyOptional()
  addOns?: Array<{ id: string; name: string; pricePaise: number; quantity: number }>;

  @ApiPropertyOptional()
  players?: Array<{ name: string; phone?: string; role?: string }>;

  @ApiPropertyOptional({ example: 'Mumbai Warriors FC' })
  teamName?: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiPropertyOptional()
  splitBill?: boolean;

  @ApiProperty({ example: '2026-12-01T11:50:00.000Z' })
  createdAt!: Date;
}
