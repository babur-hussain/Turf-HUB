import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  Headers,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { BookingService } from '../services/booking.service';
import { CreateBookingDto } from '../dto/create-booking.dto';
import { PlayerCancelBookingDto } from '../dto/cancel-booking.dto';
import { PlayerBookingQueryDto } from '../dto/booking-query.dto';
import { PlayerBookingResponseDto } from '../dto/player-booking-response.dto';
import { RefundPreviewResponseDto } from '../dto/refund-preview-response.dto';
import { IdempotencyInterceptor } from '../../idempotency/interceptors/idempotency.interceptor';
import { Idempotent } from '../../idempotency/decorators/idempotent.decorator';
import { IDEMPOTENCY_HEADER } from '@turfhub/shared';

import { SyncPaymentDto } from '../dto/sync-payment.dto';

@ApiTags('Player Bookings')
@ApiBearerAuth()
@Controller('v1/bookings')
@UseInterceptors(IdempotencyInterceptor)
export class PlayerBookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @Idempotent({ required: true })
  @ApiOperation({ summary: 'Create online booking checkout (requires Idempotency-Key)' })
  @ApiHeader({
    name: IDEMPOTENCY_HEADER,
    required: true,
    description: 'Unique client idempotency key (e.g. UUIDv4)',
  })
  async createBooking(
    @Req() req: any,
    @Body() dto: CreateBookingDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ) {
    const userId = req.user.userId;
    return this.bookingService.createOnlineBooking(userId, dto, idempotencyKey);
  }

  @Get()
  @ApiOperation({ summary: 'List bookings for the authenticated player' })
  async listBookings(@Req() req: any, @Query() query: PlayerBookingQueryDto) {
    const userId = req.user.userId;
    const res = await this.bookingService.listPlayerBookings(userId, query);
    return {
      data: res.data.map(b => this.mapToPlayerResponse(b)),
      meta: res.meta,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking detail for player (no financial fee leakage)' })
  async getBooking(@Req() req: any, @Param('id') id: string): Promise<PlayerBookingResponseDto> {
    const userId = req.user.userId;
    const booking = await this.bookingService.getPlayerBooking(userId, id);
    return this.mapToPlayerResponse(booking);
  }

  @Get(':id/refund-preview')
  @ApiOperation({ summary: 'Preview refund amount before cancellation' })
  async previewRefund(@Req() req: any, @Param('id') id: string): Promise<RefundPreviewResponseDto> {
    const userId = req.user.userId;
    return this.bookingService.previewPlayerRefund(userId, id);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel booking by player with expected refund verification' })
  async cancelBooking(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: PlayerCancelBookingDto,
  ): Promise<PlayerBookingResponseDto> {
    const userId = req.user.userId;
    const booking = await this.bookingService.cancelPlayerBooking(userId, id, dto);
    return this.mapToPlayerResponse(booking);
  }

  @Get(':id/qr')
  @ApiOperation({ summary: 'Get signed HMAC-SHA256 QR check-in payload' })
  async getQrCheckin(@Req() req: any, @Param('id') id: string) {
    const userId = req.user.userId;
    return this.bookingService.generateQrToken(userId, id);
  }

  @Post(':id/payment/sync')
  @ApiOperation({ summary: 'Sync booking payment status with gateway after client checkout' })
  async syncPayment(@Req() req: any, @Param('id') id: string, @Body() dto: SyncPaymentDto) {
    const userId = req.user.userId;
    return this.bookingService.syncBookingPayment(userId, id, dto);
  }

  private mapToPlayerResponse(booking: any): PlayerBookingResponseDto {
    return {
      id: booking._id.toString(),
      bookingCode: booking.bookingCode,
      status: booking.status,
      venueId: booking.venueId?.toString(),
      venueName: booking.venueName || 'Turf Venue',
      groundId: booking.groundId?.toString(),
      groundName: booking.groundName || 'Sports Ground',
      sport: booking.sport || 'CRICKET',
      startTime: booking.startTime,
      endTime: booking.endTime,
      slotIds: (booking.slotIds || []).map((s: any) => s.toString()),
      customer: booking.customer,
      totalPaise: booking.pricing?.totalPaise || 0,
      holdExpiresAt: booking.holdExpiresAt,
      cancellationPolicySnapshot: booking.cancellationPolicySnapshot,
      cancellation: booking.cancellation
        ? {
            by: booking.cancellation.by,
            reason: booking.cancellation.reason,
            refundPaise: booking.cancellation.refundPaise,
            at: booking.cancellation.at,
          }
        : undefined,
      checkedInAt: booking.checkedInAt,
      createdAt: booking.createdAt,
    };
  }
}
