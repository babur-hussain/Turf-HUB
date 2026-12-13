import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  Res,
  Headers,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../common/decorators/public.decorator';
import { BookingService } from '../services/booking.service';
import { CreateBookingDto } from '../dto/create-booking.dto';
import { UpdatePlayersDto } from '../dto/update-players.dto';
import { PlayerCancelBookingDto } from '../dto/cancel-booking.dto';
import { PlayerBookingQueryDto } from '../dto/booking-query.dto';
import { PlayerBookingResponseDto } from '../dto/player-booking-response.dto';
import { RefundPreviewResponseDto } from '../dto/refund-preview-response.dto';
import { IdempotencyInterceptor } from '../../idempotency/interceptors/idempotency.interceptor';
import { Idempotent } from '../../idempotency/decorators/idempotent.decorator';
import { IDEMPOTENCY_HEADER } from '@turfhub/shared';

import { IsOptional, IsString, MaxLength } from 'class-validator';
import { SyncPaymentDto } from '../dto/sync-payment.dto';

export class CancelPendingBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1024)
  checkoutToken?: string;
}

@ApiTags('Player Bookings')
@ApiBearerAuth()
@Controller('bookings')
@UseInterceptors(IdempotencyInterceptor)
export class PlayerBookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @Idempotent({ required: true })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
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
  @Idempotent({ required: false })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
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
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Get signed HMAC-SHA256 QR check-in payload' })
  async getQrCheckin(@Req() req: any, @Param('id') id: string) {
    const userId = req.user.userId;
    return this.bookingService.generateQrToken(userId, id);
  }

  @Post(':id/payment/sync')
  @Idempotent({ required: false })
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Sync booking payment status with gateway after client checkout' })
  async syncPayment(@Req() req: any, @Param('id') id: string, @Body() dto: SyncPaymentDto) {
    const userId = req.user.userId;
    return this.bookingService.syncBookingPayment(userId, id, dto);
  }

  @Get(':id/payment-status')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({
    summary: 'Live payment & refund status check (queries gateway if still pending)',
  })
  async getPaymentStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Query('refresh') refresh?: string,
  ) {
    const userId = req.user.userId;
    return this.bookingService.getPaymentStatus(userId, id, refresh !== 'false');
  }

  @Post(':id/cancel-pending')
  @Idempotent({ required: false })
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Cancel an unpaid PENDING_PAYMENT booking after verifying no gateway capture exists',
  })
  async cancelPending(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto?: CancelPendingBookingDto,
  ) {
    const userId = req.user.userId;
    return this.bookingService.cancelPendingBooking(userId, id, dto?.reason);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get(':id/checkout-page')
  @ApiOperation({ summary: 'Hosted Razorpay checkout page for web and mobile webview' })
  async getCheckoutPage(
    @Param('id') id: string,
    @Query('redirectUrl') redirectUrl: string,
    @Query('token') token: string,
    @Res() res: any,
  ) {
    const html = await this.bookingService.getCheckoutPageHtml(id, redirectUrl, token);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; img-src 'self' data: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self';",
    );
    return res.send(html);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post(':id/payment/sync-public')
  @ApiOperation({
    summary: 'Public sync endpoint called by hosted checkout page with signed checkout token',
  })
  async syncPublicPayment(@Param('id') id: string, @Body() dto: SyncPaymentDto) {
    return this.bookingService.syncPublicBookingPayment(id, dto);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post(':id/payment/cancel-public')
  @ApiOperation({
    summary: 'Public cancel-pending endpoint called by hosted checkout page with signed token',
  })
  async cancelPublicPending(@Param('id') id: string, @Body() body: CancelPendingBookingDto) {
    return this.bookingService.cancelPublicPendingBooking(id, body?.checkoutToken, body?.reason);
  }

  @Patch(':id/players')
  @ApiOperation({ summary: 'Update squad roster or team name on a booking' })
  async updatePlayers(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: UpdatePlayersDto,
  ): Promise<PlayerBookingResponseDto> {
    const userId = req.user.userId;
    const booking = await this.bookingService.updatePlayerRoster(userId, id, dto);
    return this.mapToPlayerResponse(booking);
  }

  @Post(':id/send-whatsapp')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Send or re-send booking pass & ticket directly to player WhatsApp' })
  async sendWhatsAppPass(@Req() req: any, @Param('id') id: string) {
    const userId = req.user.userId;
    return this.bookingService.sendWhatsAppPass(userId, id);
  }

  private mapToPlayerResponse(booking: any): PlayerBookingResponseDto {
    return {
      id: booking._id.toString(),
      bookingCode: booking.bookingCode,
      status: booking.status,
      venueId: booking.venueId?.toString(),
      venueName: booking.venueName || 'Turf Venue',
      venueSlug: booking.venueSlug,
      locality: booking.locality,
      razorpayKeyId: booking.razorpayKeyId,
      checkoutToken: booking.checkoutToken,
      groundId: booking.groundId?.toString(),
      groundName: booking.groundName || 'Sports Ground',
      sport: booking.sport || 'CRICKET',
      startTime: booking.startTime,
      endTime: booking.endTime,
      slotIds: (booking.slotIds || []).map((s: any) => s.toString()),
      customer: booking.customer,
      totalPaise: booking.pricing?.totalPaise || 0,
      pricing: {
        subtotalPaise: booking.pricing?.subtotalPaise ?? booking.pricing?.totalPaise ?? 0,
        discountPaise: booking.pricing?.discountPaise ?? 0,
        totalPaise: booking.pricing?.totalPaise ?? 0,
      },
      payment: booking.payment,
      paymentMethod:
        booking.paymentMethod ||
        booking.payment?.method ||
        (booking.gateway === 'MOCK' ? 'Instant Test Sandbox' : 'Razorpay UPI / Online'),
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
      gatewayOrderId: booking.gatewayOrderId,
      gateway: booking.gateway,
      addOns: booking.addOns || [],
      players: booking.players || [],
      teamName: booking.teamName,
      notes: booking.notes,
      splitBill: booking.splitBill,
      createdAt: booking.createdAt,
    };
  }
}
