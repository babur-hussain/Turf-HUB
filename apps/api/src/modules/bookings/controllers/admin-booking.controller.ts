import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  NotFoundException,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Model, Types } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { escapeRegex } from '../../../common/utils/regex.util';
import { UserRole } from '@turfhub/shared';
import { Booking, BookingDocument } from '../schemas/booking.schema';
import { AuditLogService } from '../../admin/services/audit-log.service';

export class RecordDisputeDto {
  @IsIn(['WON', 'LOST'])
  outcome!: 'WON' | 'LOST';

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  notes!: string;
}

@ApiTags('Admin Bookings')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/bookings')
export class AdminBookingController {
  constructor(
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @InjectModel('Payment')
    private readonly paymentModel: Model<any>,
    @InjectModel('Transfer')
    private readonly transferModel: Model<any>,
    @InjectModel('Refund')
    private readonly refundModel: Model<any>,
    @InjectModel('LedgerEntry')
    private readonly ledgerEntryModel: Model<any>,
    @InjectModel('Notification')
    private readonly notificationModel: Model<any>,
    @InjectModel('AuditLog')
    private readonly auditLogModel: Model<any>,
    @InjectModel('Venue')
    private readonly venueModel: Model<any>,
    @InjectModel('Tenant')
    private readonly tenantModel: Model<any>,
    private readonly auditLogService: AuditLogService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all bookings across tenants with admin search & filters' })
  @ApiResponse({ status: 200, description: 'Paginated admin bookings list' })
  async listBookings(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('flag') flag?: string,
    @Query('tenantId') tenantId?: string,
    @Query('venueId') venueId?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 50;
    const skip = (pageNum - 1) * limitNum;

    const filter: Record<string, any> = {};

    if (status) {
      filter.status = status;
    }

    if (tenantId && Types.ObjectId.isValid(tenantId)) {
      filter.tenantId = new Types.ObjectId(tenantId);
    }

    if (venueId && Types.ObjectId.isValid(venueId)) {
      filter.venueId = new Types.ObjectId(venueId);
    }

    if (flag) {
      if (flag === 'PAYMENT_MISMATCH') filter.paymentMismatch = true;
      else if (flag === 'DISPUTED') filter.disputed = true;
      else if (flag === 'TRANSFER_REVIEW') filter.transferReview = true;
    }

    if (q && q.trim()) {
      const trimmed = escapeRegex(q.trim().slice(0, 100));
      const orClauses: any[] = [
        { bookingCode: { $regex: trimmed, $options: 'i' } },
        { 'customer.phone': { $regex: trimmed, $options: 'i' } },
        { 'customer.name': { $regex: trimmed, $options: 'i' } },
      ];
      if (Types.ObjectId.isValid(q.trim())) {
        orClauses.push({ _id: new Types.ObjectId(q.trim()) });
      }
      filter.$or = orClauses;
    }

    const [rawBookings, total] = await Promise.all([
      this.bookingModel
        .find(filter, null, { bypassTenantGuard: true } as any)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      this.bookingModel.countDocuments(filter),
    ]);

    const bookings = rawBookings as any[];

    // Mask customer details
    const items = bookings.map(b => {
      const phone = b.customer?.phone || '';
      const email = b.customer?.email || '';
      const maskedPhone =
        phone.length > 5
          ? `${phone.slice(0, 3)}***${phone.slice(-3)}`
          : phone;
      const maskedEmail =
        email.includes('@')
          ? `${email.slice(0, 2)}***@${email.split('@')[1]}`
          : email;

      return {
        id: b._id.toString(),
        bookingCode: b.bookingCode,
        tenantId: b.tenantId?.toString(),
        venueId: b.venueId?.toString(),
        groundId: b.groundId?.toString(),
        venueName: b.venueName || b.venueSnapshot?.name || 'Turf Arena',
        groundName: b.groundName || b.groundSnapshot?.name || 'Main Court',
        sport: b.sport || b.groundSnapshot?.sport || 'FOOTBALL',
        customer: {
          name: b.customer?.name || 'Guest Player',
          phone: maskedPhone,
          email: maskedEmail,
          userId: b.userId?.toString(),
        },
        startTime: b.startTime,
        endTime: b.endTime,
        totalPaise: b.pricing?.totalPaise ?? b.totalPaise ?? 0,
        status: b.status,
        flags: {
          paymentMismatch: Boolean(b.paymentMismatch),
          disputed: Boolean(b.disputed),
          transferReview: Boolean(b.transferReview),
        },
        createdAt: b.createdAt,
      };
    });

    return {
      data: items,
      meta: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get complete administrative case-file for a booking' })
  @ApiResponse({ status: 200, description: 'Comprehensive booking case-file' })
  async getBookingCaseFile(@Param('id') id: string) {
    const isObjectId = Types.ObjectId.isValid(id);
    const query = isObjectId ? { _id: new Types.ObjectId(id) } : { bookingCode: id };

    const booking = (await this.bookingModel
      .findOne(query, null, { bypassTenantGuard: true } as any)
      .lean()) as any;

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const bookingId = booking._id;

    // Fetch related records in parallel
    const [
      payments,
      transfers,
      refunds,
      ledgerEntries,
      auditLogs,
      notifications,
      rawTenant,
      rawVenue,
    ] = await Promise.all([
      this.paymentModel.find({ bookingId }, null, { bypassTenantGuard: true } as any).lean(),
      this.transferModel.find({ bookingId }, null, { bypassTenantGuard: true } as any).lean(),
      this.refundModel.find({ bookingId }, null, { bypassTenantGuard: true } as any).lean(),
      this.ledgerEntryModel.find({ bookingId }, null, { bypassTenantGuard: true } as any).sort({ occurredAt: 1 }).lean(),
      this.auditLogModel.find({ entityId: bookingId.toString() }).sort({ createdAt: -1 }).limit(20).lean(),
      this.notificationModel.find({ 'meta.bookingId': bookingId.toString() }).sort({ createdAt: -1 }).limit(20).lean(),
      booking.tenantId ? this.tenantModel.findById(booking.tenantId).lean() : null,
      booking.venueId ? this.venueModel.findById(booking.venueId).lean() : null,
    ]);

    const tenant = rawTenant as any;
    const venue = rawVenue as any;

    // Mask PII by default
    const rawPhone = booking.customer?.phone || '';
    const rawEmail = booking.customer?.email || '';
    const maskedPhone =
      rawPhone.length > 5
        ? `${rawPhone.slice(0, 3)}***${rawPhone.slice(-3)}`
        : rawPhone;
    const maskedEmail =
      rawEmail.includes('@')
        ? `${rawEmail.slice(0, 2)}***@${rawEmail.split('@')[1]}`
        : rawEmail;

    // Double-entry Ledger totals check
    let totalDebitsPaise = 0;
    let totalCreditsPaise = 0;
    for (const entry of ledgerEntries) {
      if (entry.direction === 'DEBIT') totalDebitsPaise += entry.amountPaise;
      else if (entry.direction === 'CREDIT') totalCreditsPaise += entry.amountPaise;
    }
    const isLedgerBalanced = totalDebitsPaise === totalCreditsPaise;

    // Determine available admin actions
    const availableActions = [];
    if (['CONFIRMED', 'COMPLETED'].includes(booking.status)) {
      availableActions.push({
        action: 'MANUAL_REFUND',
        label: 'Manual Refund',
        description: 'Process refund to player with reason. High-risk if > ₹1,000.',
        enabled: true,
      });
      availableActions.push({
        action: 'FORCE_REFUND',
        label: 'Force Refund',
        description: 'Bypass cancellation rules and execute immediate full refund (Maker-Checker).',
        enabled: true,
      });
    }

    if (transfers.some((t: any) => t.status === 'ON_HOLD')) {
      availableActions.push({
        action: 'EARLY_TRANSFER_RELEASE',
        label: 'Release Transfer Hold',
        description: 'Release payout funds to turf owner bank account early (Maker-Checker).',
        enabled: true,
      });
    }

    if (transfers.some((t: any) => t.status === 'FAILED')) {
      availableActions.push({
        action: 'RETRY_TRANSFER',
        label: 'Retry Failed Transfer',
        description: 'Retry sending split transfer to Razorpay Route.',
        enabled: true,
      });
    }

    return {
      booking: {
        id: booking._id.toString(),
        bookingCode: booking.bookingCode,
        status: booking.status,
        startTime: booking.startTime,
        endTime: booking.endTime,
        slotIds: booking.slotIds,
        totalPaise: booking.pricing?.totalPaise ?? booking.totalPaise ?? 0,
        holdExpiresAt: booking.holdExpiresAt,
        cancellation: booking.cancellation,
        flags: {
          paymentMismatch: Boolean(booking.paymentMismatch),
          disputed: Boolean(booking.disputed),
          transferReview: Boolean(booking.transferReview),
        },
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      },
      customer: {
        name: booking.customer?.name || 'Guest Player',
        phone: maskedPhone,
        email: maskedEmail,
        userId: booking.userId?.toString(),
      },
      tenant: tenant ? {
        id: tenant._id.toString(),
        businessName: tenant.businessName,
        contactEmail: tenant.contactEmail,
        contactPhone: tenant.contactPhone,
        commissionBps: tenant.commissionBps,
      } : {
        id: booking.tenantId?.toString(),
        businessName: booking.venueName || booking.venueSnapshot?.name || 'Turf Owner',
      },
      venue: {
        id: booking.venueId?.toString(),
        name: booking.venueName || booking.venueSnapshot?.name || venue?.name || 'Turf Arena',
        city: venue?.city || 'Bengaluru',
        locality: venue?.locality || 'Indiranagar',
      },
      ground: {
        id: booking.groundId?.toString(),
        name: booking.groundName || booking.groundSnapshot?.name || 'Pitch 1',
        sport: booking.sport || booking.groundSnapshot?.sport || 'FOOTBALL',
      },
      pricingSnapshot: booking.pricing || {
        subtotalPaise: booking.pricing?.totalPaise ?? 0,
        discountPaise: 0,
        platformFeePaise: 0,
      },
      coupon: booking.couponCode ? { code: booking.couponCode } : null,
      cancellationPolicy: booking.cancellationPolicySnapshot || {
        tiers: [
          { hoursBeforeBooking: 24, refundPercentage: 100 },
          { hoursBeforeBooking: 12, refundPercentage: 50 },
          { hoursBeforeBooking: 0, refundPercentage: 0 },
        ],
      },
      payments: payments.map((p: any) => ({
        id: p._id.toString(),
        gatewayOrderId: p.gatewayOrderId,
        gatewayPaymentId: p.gatewayPaymentId,
        amountPaise: p.amountPaise,
        feePaise: p.feePaise || 0,
        taxPaise: p.taxPaise || 0,
        status: p.status,
        method: p.method || 'UPI',
        rawEvents: p.rawEvents || [],
        createdAt: p.createdAt,
      })),
      transfers: transfers.map((t: any) => ({
        id: t._id.toString(),
        transferId: t.gatewayTransferId,
        amountPaise: t.amountPaise,
        status: t.status,
        onHold: t.onHold,
        onHoldUntil: t.onHoldUntil,
        failureReason: t.failureReason,
        createdAt: t.createdAt,
      })),
      refunds: refunds.map((r: any) => ({
        id: r._id.toString(),
        refundId: r.gatewayRefundId,
        amountPaise: r.amountPaise,
        status: r.status,
        reason: r.reason,
        createdAt: r.createdAt,
      })),
      ledger: {
        entries: ledgerEntries.map((e: any) => ({
          id: e._id.toString(),
          type: e.type,
          direction: e.direction,
          account: e.account,
          amountPaise: e.amountPaise,
          occurredAt: e.occurredAt,
          meta: e.meta,
        })),
        totalDebitsPaise,
        totalCreditsPaise,
        isBalanced: isLedgerBalanced,
      },
      notifications: notifications.map((n: any) => ({
        id: n._id.toString(),
        channel: n.channel || 'INBOX',
        title: n.title,
        status: n.status || 'DELIVERED',
        createdAt: n.createdAt,
      })),
      auditEntries: auditLogs.map((a: any) => ({
        id: a._id.toString(),
        action: a.action,
        actorId: a.actorId?.toString(),
        createdAt: a.createdAt,
      })),
      availableActions,
    };
  }

  @Post(':id/dispute')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record payment dispute outcome and update booking ledger' })
  async recordDisputeOutcome(
    @Param('id') id: string,
    @Body() dto: RecordDisputeDto,
    @Req() req: any,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException({ code: 'INVALID_BOOKING_ID', message: 'Invalid booking ID' });
    }
    const adminId = req.user?.userId || req.user?.uid || 'admin';
    const booking = await this.bookingModel.findById(id, null, { bypassTenantGuard: true } as any);
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    booking.disputed = true;
    const disputeNote = `[DISPUTE ${dto.outcome}] ${dto.notes.trim()}`;
    booking.notes = booking.notes ? `${booking.notes}\n${disputeNote}` : disputeNote;
    await booking.save();

    await this.auditLogService.record({
      actorId: adminId,
      tenantId: booking.tenantId,
      action: `BOOKING_DISPUTE_${dto.outcome}`,
      entity: 'Booking',
      entityId: id,
      after: { outcome: dto.outcome, notes: dto.notes },
    });

    return {
      success: true,
      message: `Dispute marked as ${dto.outcome}.`,
      outcome: dto.outcome,
    };
  }
}
