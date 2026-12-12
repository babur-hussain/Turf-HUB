import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  Headers,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { BookingService } from '../services/booking.service';
import { CreateWalkInBookingDto } from '../dto/walk-in-booking.dto';
import { OwnerCancelBookingDto } from '../dto/cancel-booking.dto';
import { CheckInDto, NoShowDto } from '../dto/check-in.dto';
import { OwnerBookingQueryDto } from '../dto/booking-query.dto';
import { OwnerBookingResponseDto } from '../dto/owner-booking-response.dto';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireTenant } from '../../../common/decorators/tenant.decorator';
import { UserRole } from '@turfhub/shared';
import { getRequiredTenantId } from '../../../common/tenant/tenant-context';
import { IdempotencyInterceptor } from '../../idempotency/interceptors/idempotency.interceptor';
import { Idempotent } from '../../idempotency/decorators/idempotent.decorator';
import { IDEMPOTENCY_HEADER } from '@turfhub/shared';

@ApiTags('Owner Bookings')
@ApiBearerAuth()
@Controller('owner/bookings')
@RequireTenant()
@Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
@UseInterceptors(IdempotencyInterceptor)
export class OwnerBookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get aggregated bookings and revenue summary for owner' })
  async getSummary(@Query('venueId') venueId?: string) {
    const tenantId = getRequiredTenantId();
    return this.bookingService.getOwnerBookingsSummary(tenantId, venueId);
  }

  @Get()
  @ApiOperation({ summary: 'List bookings for tenant with filtering and search' })
  async listBookings(@Query() query: OwnerBookingQueryDto) {
    const tenantId = getRequiredTenantId();
    const res = await this.bookingService.listOwnerBookings(tenantId, query);
    return {
      data: res.data.map(b => this.mapToOwnerResponse(b)),
      meta: res.meta,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get owner booking detail with full financial breakdown' })
  async getBooking(@Param('id') id: string): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const booking = await this.bookingService.getOwnerBooking(tenantId, id);
    return this.mapToOwnerResponse(booking);
  }

  @Post('walk-in')
  @Idempotent({ required: true })
  @ApiOperation({ summary: 'Create walk-in booking (zero platform fee)' })
  @ApiHeader({
    name: IDEMPOTENCY_HEADER,
    required: true,
    description: 'Unique client idempotency key (e.g. UUIDv4)',
  })
  async createWalkIn(
    @Req() req: any,
    @Body() dto: CreateWalkInBookingDto,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const actor = {
      userId: req.user.userId,
      role: req.user.tenantRole || 'STAFF',
      name: req.user.name,
    };
    const booking = await this.bookingService.createWalkInBooking(
      tenantId,
      actor,
      dto,
      idempotencyKey,
    );
    return this.mapToOwnerResponse(booking);
  }

  @Post(':id/cancel')
  @Idempotent({ required: false })
  @ApiOperation({ summary: 'Owner-initiated cancellation (100% refund, 0 fee)' })
  async cancelBooking(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: OwnerCancelBookingDto,
  ): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const actor = {
      userId: req.user.userId,
      role: req.user.tenantRole || 'OWNER',
    };
    const booking = await this.bookingService.cancelOwnerBooking(tenantId, id, actor, dto);
    return this.mapToOwnerResponse(booking);
  }

  @Post(':id/check-in')
  @ApiOperation({ summary: 'Check-in player via QR signature or booking code' })
  async checkIn(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CheckInDto,
  ): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const actor = {
      userId: req.user.userId,
      name: req.user.name || 'Staff',
    };
    const booking = await this.bookingService.checkInBooking(tenantId, id, actor, dto);
    return this.mapToOwnerResponse(booking);
  }

  @Post(':id/no-show')
  @ApiOperation({ summary: 'Mark booking as NO_SHOW after 15m grace period' })
  async markNoShow(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: NoShowDto,
  ): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const actor = {
      userId: req.user.userId,
      role: req.user.tenantRole || 'STAFF',
    };
    const booking = await this.bookingService.markNoShow(tenantId, id, actor, dto);
    return this.mapToOwnerResponse(booking);
  }

  @Patch(':id/notes')
  @ApiOperation({ summary: 'Update internal notes on a booking' })
  async updateNotes(
    @Param('id') id: string,
    @Body('notes') notes: string,
  ): Promise<OwnerBookingResponseDto> {
    const tenantId = getRequiredTenantId();
    const booking = await this.bookingService.updateNotes(tenantId, id, notes);
    return this.mapToOwnerResponse(booking);
  }

  private mapToOwnerResponse(booking: any): OwnerBookingResponseDto {
    return {
      id: booking._id.toString(),
      bookingCode: booking.bookingCode,
      status: booking.status,
      source: booking.source,
      venueId: booking.venueId?.toString(),
      venueName: booking.venueName || 'Venue',
      groundId: booking.groundId?.toString(),
      groundName: booking.groundName || 'Ground',
      userId: booking.userId?.toString(),
      startTime: booking.startTime,
      endTime: booking.endTime,
      slotIds: (booking.slotIds || []).map((s: any) => s.toString()),
      customer: booking.customer,
      pricing: {
        subtotalPaise: booking.pricing?.subtotalPaise || 0,
        discountPaise: booking.pricing?.discountPaise || 0,
        totalPaise: booking.pricing?.totalPaise || 0,
        platformFeePaise: booking.pricing?.platformFeePaise || 0,
        gatewayFeePaise: booking.pricing?.gatewayFeePaise || 0,
        ownerAmountPaise: booking.pricing?.ownerAmountPaise || 0,
        commissionBpsApplied: booking.pricing?.commissionBpsApplied || 0,
      },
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
      checkedInBy: booking.checkedInBy
        ? {
            userId: booking.checkedInBy.userId?.toString(),
            name: booking.checkedInBy.name,
          }
        : undefined,
      offlinePayment: booking.offlinePayment
        ? {
            mode: booking.offlinePayment.mode,
            collectedAt: booking.offlinePayment.collectedAt,
            collectedByUserId: booking.offlinePayment.collectedByUserId?.toString(),
          }
        : undefined,
      notes: booking.notes,
      couponCode: booking.couponCode,
      teamName: booking.teamName,
      addOns: Array.isArray(booking.addOns) ? booking.addOns : undefined,
      players: Array.isArray(booking.players) ? booking.players : undefined,
      createdAt: booking.createdAt,
    };
  }
}
