import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Logger,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { InjectModel, getConnectionToken } from '@nestjs/mongoose';
import { Model, Types, Connection } from 'mongoose';
import {
  BookingStatus,
  BookingSource,
  SlotStatus,
  calcPlatformFee,
  NotificationChannel,
  NotificationPriority,
} from '@turfhub/shared';
import { Booking, BookingDocument } from '../schemas/booking.schema';
import { BookingRepository } from '../repositories/booking.repository';
import { Slot, SlotDocument } from '../../availability/schemas/slot.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Payment, PaymentDocument } from '../../payments/schemas/payment.schema';
import { Refund, RefundDocument } from '../../payments/schemas/refund.schema';
import { SlotRepository } from '../../availability/repositories/slot.repository';
import { BookingQuoteService } from '../../availability/services/booking-quote.service';
import { BookingStateMachine } from './booking-state-machine.service';
import { BookingCheckinService } from './booking-checkin.service';
import { generateBookingCode } from '../utils/booking-code.generator';
import {
  PAYMENT_GATEWAY_PORT,
  PaymentGatewayPort,
  REFUND_PORT,
  RefundPort,
} from '../../payments/ports/payment-gateway.port';
import { RefundSagaService } from '../../payments/services/refund-saga.service';
import { PaymentCaptureService } from '../../payments/services/payment-capture.service';
import { NotificationService } from '../../notifications/services/notification.service';
import { MatchRepository } from '../../scoring/repositories/match.repository';
import { MatchVisibility } from '../../scoring/schemas/match.schema';
import { runInTenantContext } from '../../../common/tenant/tenant-context';
import { SyncPaymentDto } from '../dto/sync-payment.dto';
import { CreateBookingDto } from '../dto/create-booking.dto';
import { UpdatePlayersDto } from '../dto/update-players.dto';
import { CreateWalkInBookingDto } from '../dto/walk-in-booking.dto';
import { PlayerCancelBookingDto, OwnerCancelBookingDto } from '../dto/cancel-booking.dto';
import { CheckInDto, NoShowDto } from '../dto/check-in.dto';
import { PlayerBookingQueryDto, OwnerBookingQueryDto } from '../dto/booking-query.dto';
import { RefundPreviewResponseDto } from '../dto/refund-preview-response.dto';
import { CancellationPolicy } from '../../venues/schemas/venue.schema';
import { withTransaction } from '../../../database/database.module';

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);
  private readonly SLOT_HOLD_SECONDS = 600; // 10 minutes
  private readonly MAX_CONCURRENT_PENDING = 2;
  private readonly MAX_BOOKINGS_PER_HOUR = 10;
  private readonly NO_SHOW_GRACE_MINUTES = 15;

  constructor(
    @InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(Slot.name) private readonly slotModel: Model<SlotDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Refund.name) private readonly refundModel: Model<RefundDocument>,
    private readonly bookingRepo: BookingRepository,
    private readonly slotRepo: SlotRepository,
    private readonly bookingQuoteService: BookingQuoteService,
    private readonly stateMachine: BookingStateMachine,
    private readonly checkinService: BookingCheckinService,
    @Inject(PAYMENT_GATEWAY_PORT) private readonly paymentGateway: PaymentGatewayPort,
    @Inject(REFUND_PORT) private readonly refundGateway: RefundPort,
    @Inject(getConnectionToken()) private readonly connection: Connection,
    @Optional()
    @Inject(forwardRef(() => RefundSagaService))
    private readonly refundSagaService?: RefundSagaService,
    @Optional()
    @Inject(forwardRef(() => PaymentCaptureService))
    private readonly paymentCaptureService?: PaymentCaptureService,
    @Optional()
    @Inject(forwardRef(() => NotificationService))
    private readonly notificationService?: NotificationService,
    @Optional()
    @Inject(forwardRef(() => MatchRepository))
    private readonly matchRepo?: MatchRepository,
  ) {}

  /**
   * 1. PLAYER CHECKOUT FLOW: POST /v1/bookings
   */
  async createOnlineBooking(
    userId: string,
    dto: CreateBookingDto,
    idempotencyKey: string,
  ): Promise<{
    bookingId: string;
    bookingCode: string;
    holdExpiresAt: Date;
    totalPaise: number;
    gatewayOrderId: string;
    razorpayKeyId: string;
  }> {
    const userOid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(userOid);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    // 1. Abuse limits: concurrent pending & attempts/hr
    const pendingCount = await this.bookingModel.countDocuments(
      {
        userId: userOid,
        status: BookingStatus.PENDING_PAYMENT,
      },
      { bypassTenantGuard: true } as any,
    );
    if (pendingCount >= this.MAX_CONCURRENT_PENDING) {
      throw new BadRequestException({
        code: 'TOO_MANY_PENDING_BOOKINGS',
        message: `You have reached the maximum allowed concurrent pending bookings (${this.MAX_CONCURRENT_PENDING}). Complete or wait for them to expire.`,
      });
    }

    const oneHourAgo = new Date(Date.now() - 3600000);
    const hourlyAttempts = await this.bookingModel.countDocuments(
      {
        userId: userOid,
        createdAt: { $gte: oneHourAgo },
      },
      { bypassTenantGuard: true } as any,
    );
    if (hourlyAttempts >= this.MAX_BOOKINGS_PER_HOUR) {
      throw new BadRequestException({
        code: 'BOOKING_RATE_LIMIT_EXCEEDED',
        message: 'Maximum booking attempts exceeded (10 per hour). Please try again later.',
      });
    }

    // 2. Fetch and validate ground & venue
    const groundOid = new Types.ObjectId(dto.groundId);
    const ground = await this.groundModel.findById(groundOid, null, { bypassTenantGuard: true });
    if (!ground || ground.deletedAt) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    const venue = await this.venueModel.findById(ground.venueId, null, { bypassTenantGuard: true });
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    // 3. Resolve requested slot documents
    let requestedSlots: SlotDocument[] = [];
    if (dto.slotIds && dto.slotIds.length > 0) {
      const oids = dto.slotIds.map(id => new Types.ObjectId(id));
      requestedSlots = await this.slotModel.find(
        { _id: { $in: oids }, groundId: groundOid },
        null,
        { bypassTenantGuard: true },
      );
      if (requestedSlots.length !== oids.length) {
        throw new BadRequestException({
          code: 'SLOTS_NOT_FOUND',
          message: 'One or more requested slots do not exist on this ground.',
        });
      }
    } else if (dto.date && dto.startTime && dto.durationMinutes) {
      // Find discrete slots by time range
      const quote = await this.bookingQuoteService.quoteForPlayer(
        ground._id,
        {
          date: dto.date,
          startTime: dto.startTime,
          durationMinutes: dto.durationMinutes,
        },
        userId,
      );
      const slotOids = quote.slots.map(s => new Types.ObjectId(s.slotId));
      requestedSlots = await this.slotModel.find({ _id: { $in: slotOids } }, null, {
        bypassTenantGuard: true,
      });
    } else {
      throw new BadRequestException({
        code: 'INVALID_SLOT_SELECTION',
        message: 'Must provide either slotIds or (date, startTime, durationMinutes).',
      });
    }

    // 4. Validate slot count (max 6 or ground override)
    const maxAllowedSlots = 6;
    if (requestedSlots.length === 0) {
      throw new BadRequestException({ code: 'EMPTY_SLOTS', message: 'No slots specified.' });
    }
    if (requestedSlots.length > maxAllowedSlots) {
      throw new BadRequestException({
        code: 'MAX_SLOTS_EXCEEDED',
        message: `Cannot book more than ${maxAllowedSlots} slots in a single booking.`,
      });
    }

    // 5. Sort slots by startTime and validate contiguity
    requestedSlots.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (let i = 0; i < requestedSlots.length - 1; i++) {
      const curr = requestedSlots[i]!;
      const next = requestedSlots[i + 1]!;
      if (curr.endTime.getTime() !== next.startTime.getTime()) {
        throw new BadRequestException({
          code: 'SLOTS_NOT_CONTIGUOUS',
          message: 'Requested slots must be contiguous in time without gaps.',
        });
      }
    }

    // 6. Booking cutoff check
    const now = new Date();
    const cutoffMinutes = ground.bookingCutoffMinutes ?? 30;
    const firstSlotStart = requestedSlots[0]!.startTime;
    if (firstSlotStart.getTime() < now.getTime() + cutoffMinutes * 60000) {
      throw new BadRequestException({
        code: 'BOOKING_CUTOFF_PASSED',
        message: `Booking window has closed (must book at least ${cutoffMinutes} minutes before start).`,
      });
    }

    // 7. Calculate Pricing Quote
    const slotIdStrings = requestedSlots.map(s => s._id.toString());
    const quote = await this.bookingQuoteService.quoteForOwner(
      ground._id,
      { slotIds: slotIdStrings },
      userId,
    );

    // Calculate AddOns total in integer paise
    const addOnsTotalPaise = (dto.addOns || []).reduce(
      (sum, a) => sum + Math.round((Number(a.pricePaise) || 0) * (Number(a.quantity) || 1)),
      0,
    );

    // Calculate Coupon discount in integer paise
    let discountPaise = 0;
    if (dto.couponCode) {
      const code = dto.couponCode.toUpperCase().trim();
      const grossPaise = quote.totalPaise + addOnsTotalPaise;
      if (code === 'TURF100' || code === 'SAVE100') {
        discountPaise = Math.min(10000, grossPaise);
      } else if (code === 'FIRSTMATCH' || code === 'WELCOME150') {
        discountPaise = Math.min(15000, grossPaise);
      } else if (code === 'TURFHUB20' || code === 'SAVE20') {
        discountPaise = Math.min(20000, Math.round(grossPaise * 0.2));
      }
    }

    const calculatedTotalPaise = Math.max(0, quote.totalPaise + addOnsTotalPaise - discountPaise);

    if (dto.expectedTotalPaise !== undefined && dto.expectedTotalPaise !== calculatedTotalPaise) {
      throw new ConflictException({
        code: 'PRICE_CHANGED',
        message: 'Slot pricing or add-on totals have updated',
        freshQuote: { ...quote, calculatedTotalPaise },
      });
    }

    const bookingStartTime = requestedSlots[0]!.startTime;
    const bookingEndTime = requestedSlots[requestedSlots.length - 1]!.endTime;
    const holdExpiresAt = new Date(now.getTime() + this.SLOT_HOLD_SECONDS * 1000);

    // Customer Snapshot
    const customer = {
      name: dto.customer?.name || user.name || 'TurfHub Player',
      phone: dto.customer?.phone || user.phone || '',
      email: dto.customer?.email || user.email || '',
    };

    // 8. Atomic transaction: Hold slots + Create Booking + Create Gateway Order
    return withTransaction(this.connection, async session => {
      // Hold slots atomically
      await this.slotRepo.holdSlots(
        slotIdStrings,
        userId,
        this.SLOT_HOLD_SECONDS,
        ground.tenantId,
        session,
      );

      // Generate unique booking code with retries
      let bookingCode = generateBookingCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const existingCode = await this.bookingModel.findOne({ bookingCode }, null, {
          session,
          bypassTenantGuard: true,
        } as any);
        if (!existingCode) break;
        bookingCode = generateBookingCode();
      }

      // Create booking in PENDING_PAYMENT
      const bookingDoc = new this.bookingModel({
        tenantId: ground.tenantId,
        venueId: ground.venueId,
        groundId: ground._id,
        userId: userOid,
        slotIds: requestedSlots.map(s => s._id),
        startTime: bookingStartTime,
        endTime: bookingEndTime,
        source: BookingSource.ONLINE,
        status: BookingStatus.PENDING_PAYMENT,
        statusHistory: [
          {
            from: BookingStatus.PENDING_PAYMENT,
            to: BookingStatus.PENDING_PAYMENT,
            at: now,
            actor: { userId: userOid, role: 'PLAYER' },
            reason: 'Booking initiated at checkout',
          },
        ],
        bookingCode,
        pricing: {
          subtotalPaise: quote.subtotalPaise + addOnsTotalPaise,
          discountPaise,
          totalPaise: calculatedTotalPaise,
          platformFeePaise: quote.platformFeePaise,
          gatewayFeePaise: 0,
          ownerAmountPaise: quote.ownerAmountPaise + addOnsTotalPaise,
          commissionBpsApplied: quote.commissionBps,
        },
        customer,
        idempotencyKey,
        holdExpiresAt,
        cancellationPolicySnapshot: quote.cancellationPolicy,
        reminders: { sent120m: false, sent30m: false },
        notes: dto.notes,
        teamName: dto.teamName,
        addOns: dto.addOns || [],
        players: dto.players || [],
        splitBill: Boolean(dto.splitBill),
      });

      await bookingDoc.save({ session });

      // Create payment gateway order
      let gatewayOrder;
      try {
        gatewayOrder = await this.paymentGateway.createOrder({
          amountPaise: calculatedTotalPaise,
          currency: 'INR',
          receipt: bookingDoc._id.toString(),
          notes: {
            bookingId: bookingDoc._id.toString(),
            bookingCode: bookingDoc.bookingCode,
          },
        });
      } catch (err: any) {
        this.logger.error(`Failed to create gateway order for booking: ${err.message}`);
        const errCode = err.response?.code || err.code;
        if (errCode === 'PAYMENT_PROVIDER_UNAVAILABLE' || errCode === 'PAYMENTS_DISABLED') {
          throw err;
        }
        throw new BadRequestException({
          code: 'PAYMENT_GATEWAY_ERROR',
          message: 'Unable to initiate payment with gateway. Please try again.',
        });
      }

      // Create Payment document
      const paymentDoc = new this.paymentModel({
        tenantId: ground.tenantId,
        bookingId: bookingDoc._id,
        userId: userOid,
        gatewayOrderId: gatewayOrder.orderId,
        amountPaise: calculatedTotalPaise,
        status: 'CREATED',
      });
      await paymentDoc.save({ session });

      bookingDoc.paymentId = paymentDoc._id as Types.ObjectId;
      await bookingDoc.save({ session });

      // Emit booking.created
      this.stateMachine.emitTransitionEvent(bookingDoc);

      const isMock =
        process.env.RAZORPAY_MODE === 'mock' || process.env.ALLOW_MOCKS_IN_PROD === 'true';

      return {
        bookingId: bookingDoc._id.toString(),
        bookingCode: bookingDoc.bookingCode,
        holdExpiresAt,
        totalPaise: calculatedTotalPaise,
        gatewayOrderId: gatewayOrder.orderId,
        razorpayKeyId: gatewayOrder.keyId,
        gateway: isMock ? 'MOCK' : 'RAZORPAY',
      };
    });
  }

  /**
   * 2. CONFIRM BOOKING FROM PAYMENT CAPTURE
   */
  async confirmBookingFromPayment(
    bookingId: string,
    paymentInfo: { paymentId: string; method?: string },
  ): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status === BookingStatus.CONFIRMED) {
      return booking; // Idempotent return
    }

    return withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      if (currentBooking.status === BookingStatus.CONFIRMED) {
        return currentBooking; // Idempotent return across retries
      }

      // Transition state
      this.stateMachine.transition(
        currentBooking,
        BookingStatus.CONFIRMED,
        { userId: currentBooking.userId, role: 'SYSTEM' },
        'Payment captured successfully',
      );

      // Confirm slots
      await this.slotRepo.confirmSlots(
        currentBooking.slotIds,
        currentBooking._id,
        session,
        currentBooking.tenantId,
      );

      // Update payment record
      if (currentBooking.paymentId) {
        await this.paymentModel.updateOne(
          { _id: currentBooking.paymentId, tenantId: currentBooking.tenantId },
          {
            $set: {
              status: 'CAPTURED',
              gatewayPaymentId: paymentInfo.paymentId,
              method: paymentInfo.method || 'upi',
              capturedAt: new Date(),
            },
          },
          { session, bypassTenantGuard: true } as any,
        );
      }

      currentBooking.holdExpiresAt = undefined;
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });
  }

  /**
   * 3. PAYMENT FAILED / ABORTED
   */
  async failBookingPayment(bookingId: string, reason = 'Payment failed'): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      return booking;
    }

    return withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      if (currentBooking.status === BookingStatus.CANCELLED) {
        return currentBooking;
      }

      this.stateMachine.transition(
        currentBooking,
        BookingStatus.CANCELLED,
        { userId: currentBooking.userId, role: 'SYSTEM' },
        reason,
      );

      currentBooking.cancellation = {
        by: 'SYSTEM',
        reason,
        refundPaise: 0,
        at: new Date(),
      };

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId);
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });
  }

  /**
   * 4. EXPIRE BOOKING (hold timeout)
   */
  async expireBooking(bookingId: string): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      return booking;
    }

    return withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      if (currentBooking.status === BookingStatus.EXPIRED) {
        return currentBooking;
      }

      this.stateMachine.transition(
        currentBooking,
        BookingStatus.EXPIRED,
        { role: 'SYSTEM' },
        'Payment hold expired',
      );

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId);
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });
  }

  /**
   * 5. PLAYER REFUND PREVIEW: GET /v1/bookings/:id/refund-preview
   */
  async previewPlayerRefund(userId: string, bookingId: string): Promise<RefundPreviewResponseDto> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot view refund preview for another user booking',
      });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException({
        code: 'BOOKING_NOT_REFUNDABLE',
        message: `Booking in status ${booking.status} is not eligible for cancellation or refund.`,
      });
    }

    const now = new Date();
    const calculation = this.calculateRefund(booking, now);

    return {
      refundable: calculation.refundable,
      hoursBeforeStart: calculation.hoursBeforeStart,
      refundPercent: calculation.refundPercent,
      refundPaise: calculation.refundPaise,
      retainedPaise: calculation.retainedPaise,
      originalTotalPaise: booking.pricing.totalPaise,
      cancellationPolicy: booking.cancellationPolicySnapshot!,
      cancellationCutoff: calculation.cancellationCutoff,
    };
  }

  /**
   * 6. PLAYER CANCELLATION: POST /v1/bookings/:id/cancel
   */
  async cancelPlayerBooking(
    userId: string,
    bookingId: string,
    dto: PlayerCancelBookingDto,
  ): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot cancel another user booking',
      });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException({
        code: 'BOOKING_CANNOT_BE_CANCELLED',
        message: `Booking in status ${booking.status} cannot be cancelled.`,
      });
    }

    const now = new Date();
    const calculation = this.calculateRefund(booking, now);

    // Guard against time-boundary race condition
    if (calculation.refundPaise !== dto.expectedRefundPaise) {
      throw new ConflictException({
        code: 'REFUND_CHANGED',
        message: `Refund amount changed from expected ${dto.expectedRefundPaise} paise to ${calculation.refundPaise} paise due to elapsed time. Please preview and confirm again.`,
        currentRefundPaise: calculation.refundPaise,
        expectedRefundPaise: dto.expectedRefundPaise,
      });
    }

    const updatedBooking = await withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      // 1. Transition booking state (idempotent across transaction retries)
      if (currentBooking.status !== BookingStatus.CANCELLED) {
        this.stateMachine.transition(
          currentBooking,
          BookingStatus.CANCELLED,
          { userId, role: 'PLAYER' },
          dto.reason || 'Cancelled by player',
        );
      }

      // 2. Recalculate platform fee on retained amount only
      // Refunded amount carries zero platform fee
      const retainedPaise = calculation.retainedPaise;
      const commissionBps = currentBooking.pricing.commissionBpsApplied || 250;
      const newPlatformFeePaise =
        retainedPaise > 0 ? calcPlatformFee(retainedPaise, commissionBps) : 0;
      const newOwnerAmountPaise = retainedPaise - newPlatformFeePaise;

      currentBooking.pricing.platformFeePaise = newPlatformFeePaise;
      currentBooking.pricing.ownerAmountPaise = newOwnerAmountPaise;

      currentBooking.cancellation = {
        by: 'CUSTOMER',
        reason: dto.reason || 'Cancelled by player',
        refundPaise: calculation.refundPaise,
        at: now,
      };

      // 3. Release slots back to AVAILABLE
      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId);
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });

    // 4. Process gateway refund saga after transaction commits successfully
    if (calculation.refundPaise > 0 && updatedBooking.paymentId) {
      if (this.refundSagaService) {
        const sagaResult = await this.refundSagaService.executeRefundSaga({
          bookingId: updatedBooking._id.toString(),
          refundPaise: calculation.refundPaise,
          retainedPaise: calculation.retainedPaise,
          reason: dto.reason || 'Player cancellation',
          initiatedBy: 'PLAYER',
        });
        updatedBooking.refundId = sagaResult.refund._id as Types.ObjectId;
      } else {
        const payment = await this.paymentModel.findById(updatedBooking.paymentId, null, {
          bypassTenantGuard: true,
        });
        if (payment && payment.gatewayPaymentId) {
          const refundRes = await this.refundGateway.createRefund({
            paymentId: payment.gatewayPaymentId,
            amountPaise: calculation.refundPaise,
            notes: { bookingId: updatedBooking._id.toString() },
          });

          const refundDoc = new this.refundModel({
            tenantId: updatedBooking.tenantId,
            bookingId: updatedBooking._id,
            paymentId: payment._id,
            gatewayRefundId: refundRes.refundId,
            amountPaise: calculation.refundPaise,
            status: 'PROCESSED',
            reason: dto.reason || 'Player cancellation',
          });
          await refundDoc.save();
          updatedBooking.refundId = refundDoc._id as Types.ObjectId;
          await this.bookingModel.updateOne(
            { _id: updatedBooking._id },
            { $set: { refundId: refundDoc._id } },
            { bypassTenantGuard: true } as any,
          );
        }
      }
    }

    return updatedBooking;
  }

  /**
   * 7. OWNER WALK-IN BOOKING: POST /v1/owner/bookings/walk-in
   */
  async createWalkInBooking(
    tenantId: string,
    actor: { userId: string; role: string; name?: string },
    dto: CreateWalkInBookingDto,
    idempotencyKey: string,
  ): Promise<BookingDocument> {
    const tenantOid = new Types.ObjectId(tenantId);
    const groundOid = new Types.ObjectId(dto.groundId);

    const ground = await this.groundModel.findOne({
      _id: groundOid,
      tenantId: tenantOid,
    });
    if (!ground || ground.deletedAt) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    if (!dto.slotIds || dto.slotIds.length === 0 || dto.slotIds.length > 6) {
      throw new BadRequestException({
        code: 'INVALID_SLOTS_COUNT',
        message: 'Must select between 1 and 6 slots for walk-in.',
      });
    }

    const slotOids = dto.slotIds.map(id => new Types.ObjectId(id));
    const slots = await this.slotModel.find({
      _id: { $in: slotOids },
      groundId: groundOid,
      tenantId: tenantOid,
    });

    if (slots.length !== slotOids.length) {
      throw new BadRequestException({
        code: 'SLOTS_NOT_FOUND',
        message: 'One or more slots were not found.',
      });
    }

    // Verify slots are AVAILABLE
    const unavailable = slots.filter(s => s.status !== SlotStatus.AVAILABLE);
    if (unavailable.length > 0) {
      throw new ConflictException({
        code: 'SLOTS_UNAVAILABLE',
        message: 'One or more slots are already booked or held.',
      });
    }

    slots.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (let i = 0; i < slots.length - 1; i++) {
      if (slots[i]!.endTime.getTime() !== slots[i + 1]!.startTime.getTime()) {
        throw new BadRequestException({
          code: 'SLOTS_NOT_CONTIGUOUS',
          message: 'Slots must be contiguous.',
        });
      }
    }

    const now = new Date();
    // Quote pricing for owner
    const quote = await this.bookingQuoteService.quoteForOwner(
      ground._id,
      { slotIds: dto.slotIds },
      actor.userId,
    );

    return withTransaction(this.connection, async session => {
      let bookingCode = generateBookingCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const existingCode = await this.bookingModel.findOne({ bookingCode }, null, {
          session,
          bypassTenantGuard: true,
        } as any);
        if (!existingCode) break;
        bookingCode = generateBookingCode();
      }

      // Walk-in booking: 0% platform fee, full amount belongs to owner
      const bookingDoc = new this.bookingModel({
        tenantId: tenantOid,
        venueId: ground.venueId,
        groundId: ground._id,
        userId: new Types.ObjectId(actor.userId), // Owned by staff/operator
        slotIds: slotOids,
        startTime: slots[0]!.startTime,
        endTime: slots[slots.length - 1]!.endTime,
        source: BookingSource.WALK_IN,
        status: BookingStatus.CONFIRMED,
        statusHistory: [
          {
            from: BookingStatus.CONFIRMED,
            to: BookingStatus.CONFIRMED,
            at: now,
            actor: { userId: actor.userId, role: actor.role },
            reason: `Walk-in booking created by staff (${dto.paymentMode})`,
          },
        ],
        bookingCode,
        pricing: {
          subtotalPaise: quote.subtotalPaise,
          discountPaise: 0,
          totalPaise: quote.subtotalPaise,
          platformFeePaise: 0, // No platform fee on walk-ins
          gatewayFeePaise: 0,
          ownerAmountPaise: quote.subtotalPaise,
          commissionBpsApplied: 0,
        },
        customer: dto.customer,
        idempotencyKey,
        cancellationPolicySnapshot: quote.cancellationPolicy,
        offlinePayment: {
          mode: dto.paymentMode,
          collectedAt: now,
          collectedByUserId: new Types.ObjectId(actor.userId),
        },
        notes: dto.notes,
        reminders: { sent120m: false, sent30m: false },
      });

      await bookingDoc.save({ session });

      // Confirm slots immediately
      await this.slotRepo.confirmSlots(slotOids, bookingDoc._id, session, tenantOid);

      this.stateMachine.emitTransitionEvent(bookingDoc);
      return bookingDoc;
    });
  }

  /**
   * 8. OWNER-INITIATED CANCELLATION: POST /v1/owner/bookings/:id/cancel
   * Always 100% refund to customer, 0 platform fee.
   */
  async cancelOwnerBooking(
    _tenantId: string,
    bookingId: string,
    actor: { userId: string; role: string },
    dto: OwnerCancelBookingDto,
  ): Promise<BookingDocument> {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException({
        code: 'BOOKING_CANNOT_BE_CANCELLED',
        message: `Booking in status ${booking.status} cannot be cancelled.`,
      });
    }

    const updatedBooking = await withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      if (currentBooking.status !== BookingStatus.CANCELLED) {
        this.stateMachine.transition(
          currentBooking,
          BookingStatus.CANCELLED,
          actor as any,
          dto.reason,
        );
      }

      const refundPaise =
        currentBooking.source === BookingSource.ONLINE ? currentBooking.pricing.totalPaise : 0;

      // Platform fee becomes 0 on owner-initiated cancellation
      currentBooking.pricing.platformFeePaise = 0;
      currentBooking.pricing.ownerAmountPaise = 0;

      currentBooking.cancellation = {
        by: 'TURF_OWNER',
        reason: dto.reason,
        refundPaise,
        at: new Date(),
      };

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId);
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });

    const refundPaise =
      updatedBooking.source === BookingSource.ONLINE ? updatedBooking.pricing.totalPaise : 0;
    if (refundPaise > 0 && updatedBooking.paymentId) {
      if (this.refundSagaService) {
        const sagaResult = await this.refundSagaService.executeRefundSaga({
          bookingId: updatedBooking._id.toString(),
          refundPaise,
          retainedPaise: 0,
          reason: dto.reason,
          initiatedBy: 'OWNER',
        });
        updatedBooking.refundId = sagaResult.refund._id as Types.ObjectId;
      } else {
        const payment = await this.paymentModel.findById(updatedBooking.paymentId, null, {
          bypassTenantGuard: true,
        });
        if (payment && payment.gatewayPaymentId) {
          const refundRes = await this.refundGateway.createRefund({
            paymentId: payment.gatewayPaymentId,
            amountPaise: refundPaise,
            notes: { reason: dto.reason },
          });

          const refundDoc = new this.refundModel({
            tenantId: updatedBooking.tenantId,
            bookingId: updatedBooking._id,
            paymentId: payment._id,
            gatewayRefundId: refundRes.refundId,
            amountPaise: refundPaise,
            status: 'PROCESSED',
            reason: dto.reason,
          });
          await refundDoc.save();
          updatedBooking.refundId = refundDoc._id as Types.ObjectId;
          await this.bookingModel.updateOne(
            { _id: updatedBooking._id },
            { $set: { refundId: refundDoc._id } },
            { bypassTenantGuard: true } as any,
          );
        }
      }
    }

    return updatedBooking;
  }

  /**
   * 9. PLAYER CHECK-IN: POST /v1/owner/bookings/:id/check-in
   */
  async checkInBooking(
    _tenantId: string,
    bookingId: string,
    actor: { userId: string; name?: string },
    dto: CheckInDto,
  ): Promise<BookingDocument> {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException({
        code: 'CHECKIN_INVALID_STATUS',
        message: `Cannot check in booking in status ${booking.status}.`,
      });
    }

    if (booking.checkedInAt) {
      return booking; // Idempotent check-in
    }

    // Validate check-in time window
    this.checkinService.validateCheckinWindow(booking);

    // Verify token or booking code
    if (dto.qrToken) {
      let payload;
      try {
        payload = JSON.parse(dto.qrToken);
      } catch {
        throw new BadRequestException({
          code: 'INVALID_QR_TOKEN',
          message: 'Invalid QR token JSON',
        });
      }
      if (!this.checkinService.verifySignature(payload)) {
        throw new BadRequestException({
          code: 'INVALID_QR_SIGNATURE',
          message: 'QR check-in token has expired or is invalid.',
        });
      }
      if (payload.bookingId !== booking._id.toString()) {
        throw new BadRequestException({
          code: 'BOOKING_MISMATCH',
          message: 'QR token belongs to a different booking.',
        });
      }
    } else if (dto.bookingCode) {
      if (booking.bookingCode.toUpperCase() !== dto.bookingCode.toUpperCase().trim()) {
        throw new BadRequestException({
          code: 'BOOKING_CODE_MISMATCH',
          message: 'Provided booking code does not match this booking.',
        });
      }
    }

    booking.checkedInAt = new Date();
    booking.checkedInBy = {
      userId: new Types.ObjectId(actor.userId),
      name: actor.name || 'Staff',
    };

    await booking.save();
    return booking;
  }

  /**
   * 10. NO SHOW: POST /v1/owner/bookings/:id/no-show
   */
  async markNoShow(
    _tenantId: string,
    bookingId: string,
    actor: { userId: string; role: string },
    dto: NoShowDto,
  ): Promise<BookingDocument> {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new BadRequestException({
        code: 'INVALID_STATUS',
        message: `Cannot mark booking in status ${booking.status} as NO_SHOW.`,
      });
    }

    if (booking.checkedInAt) {
      throw new BadRequestException({
        code: 'ALREADY_CHECKED_IN',
        message: 'Cannot mark a checked-in booking as NO_SHOW.',
      });
    }

    const now = new Date();
    const graceCutoff = new Date(booking.startTime.getTime() + this.NO_SHOW_GRACE_MINUTES * 60000);
    if (now < graceCutoff) {
      throw new BadRequestException({
        code: 'NO_SHOW_GRACE_PERIOD_ACTIVE',
        message: `Cannot mark NO_SHOW until ${this.NO_SHOW_GRACE_MINUTES} minutes after start time.`,
      });
    }

    this.stateMachine.transition(
      booking,
      BookingStatus.NO_SHOW,
      actor as any,
      dto.reason || 'Customer failed to show up',
    );

    await booking.save();
    this.stateMachine.emitTransitionEvent(booking);
    return booking;
  }

  /**
   * 11. UPDATE NOTES: PATCH /v1/owner/bookings/:id/notes
   */
  async updateNotes(_tenantId: string, bookingId: string, notes: string): Promise<BookingDocument> {
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    booking.notes = notes;
    await booking.save();
    return booking;
  }

  /**
   * 12. SUMMARY STATS: GET /v1/owner/bookings/summary
   */
  async getOwnerBookingsSummary(tenantId: string, venueId?: string) {
    return this.bookingRepo.getSummaryStats(tenantId, venueId);
  }

  /**
   * 13. LIST PLAYER BOOKINGS: GET /v1/bookings
   */
  async listPlayerBookings(userId: string, query: PlayerBookingQueryDto) {
    const userOid = new Types.ObjectId(userId);
    const filter: any = { userId: userOid };
    const now = new Date();

    if (query.status === 'upcoming') {
      filter.status = BookingStatus.CONFIRMED;
      filter.startTime = { $gte: now };
    } else if (query.status === 'past') {
      filter.$or = [
        { status: BookingStatus.COMPLETED },
        { status: BookingStatus.CONFIRMED, endTime: { $lt: now } },
      ];
    } else if (query.status === 'cancelled') {
      filter.status = {
        $in: [BookingStatus.CANCELLED, BookingStatus.EXPIRED, BookingStatus.NO_SHOW],
      };
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [bookings, total] = await Promise.all([
      this.bookingModel
        .find(filter, null, { bypassTenantGuard: true })
        .sort({ startTime: query.status === 'upcoming' ? 1 : -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.bookingModel.countDocuments(filter, { bypassTenantGuard: true } as any),
    ]);

    return {
      data: bookings,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * 14. GET PLAYER BOOKING: GET /v1/bookings/:id
   */
  async getPlayerBooking(userId: string, bookingId: string): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot access another player booking',
      });
    }

    const isMock =
      process.env.RAZORPAY_MODE === 'mock' || process.env.ALLOW_MOCKS_IN_PROD === 'true';
    let gatewayOrderId: string | undefined;
    let paymentDetails: any = undefined;
    if (booking.paymentId) {
      const payment = await this.paymentModel.findById(booking.paymentId, null, {
        bypassTenantGuard: true,
      });
      if (payment) {
        gatewayOrderId = payment.gatewayOrderId;
        paymentDetails = {
          paymentId: payment.gatewayPaymentId,
          orderId: payment.gatewayOrderId,
          method: payment.method || (isMock ? 'Instant Test Sandbox' : 'Razorpay UPI / Online'),
          status: payment.status,
          amountPaise: payment.amountPaise,
          capturedAt: payment.capturedAt,
        };
      }
    }

    const ground = await this.groundModel.findById(booking.groundId, null, {
      bypassTenantGuard: true,
    });
    const venue = ground
      ? await this.venueModel.findById(ground.venueId, null, { bypassTenantGuard: true })
      : null;

    const bookingObj: any = booking.toObject ? booking.toObject() : booking;
    bookingObj.gatewayOrderId = gatewayOrderId;
    bookingObj.gateway = isMock ? 'MOCK' : 'RAZORPAY';
    bookingObj.payment = paymentDetails;
    bookingObj.paymentMethod =
      paymentDetails?.method || (isMock ? 'Instant Test Sandbox' : 'Razorpay UPI / Online');
    bookingObj.venueName = venue?.name || bookingObj.venueName || 'Turf Venue';
    bookingObj.groundName = ground?.name || bookingObj.groundName || 'Pitch 1';

    if (this.matchRepo && booking.tenantId) {
      try {
        const linked = await runInTenantContext(
          { tenantId: booking.tenantId.toString(), isSystem: true },
          () => this.matchRepo!.findByBookingIds([booking._id]),
        );
        const visibleMatch = linked.find(
          m => !m.isHidden && m.visibility !== MatchVisibility.PRIVATE,
        );
        if (visibleMatch) {
          bookingObj.linkedMatch = {
            matchId: visibleMatch._id.toString(),
            sport: visibleMatch.sport,
            status: visibleMatch.status,
          };
        }
      } catch {
        // Non-fatal: omit linkedMatch if scoring store lookup unavailable
      }
    }

    return bookingObj;
  }

  /**
   * 15. LIST OWNER BOOKINGS: GET /v1/owner/bookings
   */
  async listOwnerBookings(tenantId: string, query: OwnerBookingQueryDto) {
    const filter: any = {};
    if (query.venueId) filter.venueId = new Types.ObjectId(query.venueId);
    if (query.groundId) filter.groundId = new Types.ObjectId(query.groundId);
    if (query.status) filter.status = query.status;

    if (query.from || query.to) {
      filter.startTime = {};
      if (query.from) filter.startTime.$gte = new Date(`${query.from}T00:00:00.000Z`);
      if (query.to) filter.startTime.$lte = new Date(`${query.to}T23:59:59.999Z`);
    }

    if (query.search) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { bookingCode: searchRegex },
        { 'customer.name': searchRegex },
        { 'customer.phone': searchRegex },
      ];
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [bookings, total] = await Promise.all([
      this.bookingRepo.find(filter, null, {
        sort: { startTime: -1 },
        skip,
        limit,
      }),
      this.bookingModel.countDocuments({
        ...filter,
        tenantId: new Types.ObjectId(tenantId),
      }),
    ]);

    return {
      data: bookings,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * 16. GET OWNER BOOKING: GET /v1/owner/bookings/:id
   */
  async getOwnerBooking(_tenantId: string, bookingId: string): Promise<BookingDocument> {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    const booking = await this.bookingRepo.findById(bookingId);
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    return booking;
  }

  /**
   * 17. GENERATE QR TOKEN: GET /v1/bookings/:id/qr
   */
  async generateQrToken(userId: string, bookingId: string) {
    const booking = await this.getPlayerBooking(userId, bookingId);
    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.COMPLETED) {
      throw new BadRequestException({
        code: 'QR_NOT_AVAILABLE',
        message: 'QR check-in token is only available for active or confirmed bookings.',
      });
    }

    return this.checkinService.generateQrPayload(booking);
  }

  /**
   * Pure Helper: Multi-tier cancellation refund calculation
   */
  private calculateRefund(
    booking: BookingDocument,
    now: Date,
  ): {
    refundable: boolean;
    hoursBeforeStart: number;
    refundPercent: number;
    refundPaise: number;
    retainedPaise: number;
    cancellationCutoff: Date | null;
  } {
    const policy: CancellationPolicy | undefined = booking.cancellationPolicySnapshot;
    const startTimeMs = booking.startTime.getTime();
    const nowMs = now.getTime();
    const diffHours = (startTimeMs - nowMs) / 3600000;

    if (!policy || !policy.tiers || policy.tiers.length === 0 || diffHours <= 0) {
      return {
        refundable: false,
        hoursBeforeStart: Math.max(0, Number(diffHours.toFixed(1))),
        refundPercent: 0,
        refundPaise: 0,
        retainedPaise: booking.pricing.totalPaise,
        cancellationCutoff: null,
      };
    }

    // Applicable tier is the largest tier.hoursBeforeStart <= diffHours
    const tiers = [...(policy.tiers || [])].sort((a, b) => b.hoursBeforeStart - a.hoursBeforeStart);
    const matchedTier = tiers.find(t => diffHours >= t.hoursBeforeStart);

    const refundPercent = matchedTier ? matchedTier.refundPercent : 0;
    const totalPaise = booking.pricing.totalPaise;
    const refundPaise = Math.floor((totalPaise * refundPercent) / 100);
    const retainedPaise = totalPaise - refundPaise;

    // Cutoff timestamp where refund is > 0
    const minTier = tiers.reduce(
      (min, t) => (t.hoursBeforeStart < min ? t.hoursBeforeStart : min),
      Infinity,
    );
    const cancellationCutoff =
      minTier !== Infinity ? new Date(startTimeMs - minTier * 3600000) : null;

    return {
      refundable: refundPercent > 0,
      hoursBeforeStart: Number(diffHours.toFixed(2)),
      refundPercent,
      refundPaise,
      retainedPaise,
      cancellationCutoff,
    };
  }

  /**
   * 11. PLAYER PAYMENT SYNC: POST /v1/bookings/:id/payment/sync
   */
  async syncBookingPayment(
    userId: string,
    bookingId: string,
    dto: SyncPaymentDto,
  ): Promise<{
    status: BookingStatus;
    bookingCode: string;
    isConfirmed: boolean;
    paymentMismatch?: boolean;
  }> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot sync another user booking',
      });
    }

    if (booking.status === BookingStatus.CONFIRMED) {
      return {
        status: booking.status,
        bookingCode: booking.bookingCode,
        isConfirmed: true,
      };
    }

    const payment = await this.paymentModel.findById(booking.paymentId, null, {
      bypassTenantGuard: true,
    });
    if (!payment) {
      throw new NotFoundException({
        code: 'PAYMENT_NOT_FOUND',
        message: 'Payment record not found',
      });
    }

    const paymentId = dto.razorpayPaymentId || dto.paymentId || payment.gatewayPaymentId;
    const orderId = dto.razorpayOrderId || dto.orderId || payment.gatewayOrderId;

    if (paymentId && (this.paymentGateway as any).setMockPayment) {
      if (
        paymentId.startsWith('pay_mock_') ||
        (this.paymentGateway as any).getMode?.() === 'mock'
      ) {
        (this.paymentGateway as any).setMockPayment(paymentId, {
          paymentId,
          orderId,
          amountPaise: booking.pricing.totalPaise,
          currency: 'INR',
          status: 'captured',
          method: 'upi',
          feePaise: 0,
          taxPaise: 0,
          capturedAt: new Date(),
        });
      }
    }

    if (paymentId && this.paymentCaptureService) {
      await this.paymentCaptureService.processPaymentCaptured({
        paymentId,
        orderId,
      });
    }

    const updated = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });

    return {
      status: updated!.status,
      bookingCode: updated!.bookingCode,
      isConfirmed: updated!.status === BookingStatus.CONFIRMED,
      paymentMismatch: updated!.paymentMismatch,
    };
  }

  /**
   * 11b. PUBLIC PAYMENT SYNC: POST /v1/bookings/:id/payment/sync-public
   */
  async syncPublicBookingPayment(
    bookingId: string,
    dto: SyncPaymentDto,
  ): Promise<{
    status: BookingStatus;
    bookingCode: string;
    isConfirmed: boolean;
    paymentMismatch?: boolean;
    message?: string;
  }> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.status === BookingStatus.CONFIRMED) {
      return {
        status: booking.status,
        bookingCode: booking.bookingCode,
        isConfirmed: true,
      };
    }

    const payment = await this.paymentModel.findById(booking.paymentId, null, {
      bypassTenantGuard: true,
    });
    if (!payment) {
      throw new NotFoundException({
        code: 'PAYMENT_NOT_FOUND',
        message: 'Payment record not found',
      });
    }

    const paymentId = dto.razorpayPaymentId || dto.paymentId || payment.gatewayPaymentId;
    const orderId = dto.razorpayOrderId || dto.orderId || payment.gatewayOrderId;

    if (!paymentId) {
      throw new BadRequestException({
        code: 'PAYMENT_ID_REQUIRED',
        message: 'Payment ID is required to sync payment',
      });
    }

    if ((this.paymentGateway as any).setMockPayment) {
      if (
        paymentId.startsWith('pay_mock_') ||
        (this.paymentGateway as any).getMode?.() === 'mock'
      ) {
        (this.paymentGateway as any).setMockPayment(paymentId, {
          paymentId,
          orderId,
          amountPaise: booking.pricing.totalPaise,
          currency: 'INR',
          status: 'captured',
          method: 'upi',
          feePaise: 0,
          taxPaise: 0,
          capturedAt: new Date(),
        });
      }
    }

    if (this.paymentCaptureService) {
      await this.paymentCaptureService.processPaymentCaptured({
        paymentId,
        orderId,
      });
    }

    const updated = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });

    return {
      status: updated!.status,
      bookingCode: updated!.bookingCode,
      isConfirmed: updated!.status === BookingStatus.CONFIRMED,
      paymentMismatch: updated!.paymentMismatch,
    };
  }

  /**
   * 11c. HOSTED RAZORPAY CHECKOUT HTML: GET /v1/bookings/:id/checkout-page
   */
  async getCheckoutPageHtml(bookingId: string, redirectUrl?: string): Promise<string> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      return this.renderHtmlMessage(
        'Booking Not Found',
        'This match booking does not exist or may have been cancelled.',
        '#EF4444',
      );
    }

    const ground = await this.groundModel.findById(booking.groundId, null, {
      bypassTenantGuard: true,
    });
    const venue = ground
      ? await this.venueModel.findById(ground.venueId, null, { bypassTenantGuard: true })
      : null;
    const payment = await this.paymentModel.findById(booking.paymentId, null, {
      bypassTenantGuard: true,
    });

    const keyId =
      this.paymentGateway && typeof this.paymentGateway.getKeyId === 'function'
        ? this.paymentGateway.getKeyId()
        : 'rzp_test_placeholder';

    const gatewayOrderId = payment?.gatewayOrderId || '';
    const totalPaise = booking.pricing?.totalPaise || 0;
    const totalRupees = (totalPaise / 100).toLocaleString('en-IN');
    const customerName = booking.customer?.name || 'TurfHub Player';
    const customerPhone = booking.customer?.phone || '';
    const customerEmail = booking.customer?.email || '';
    const venueName = venue?.name || 'TurfHub Sports Arena';
    const groundName = ground?.name || 'Pitch 1';

    const dateFormatted = new Date(booking.startTime).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const startTimeFormatted = new Date(booking.startTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const endTimeFormatted = new Date(booking.endTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const slotTimeStr = `${startTimeFormatted} - ${endTimeFormatted}`;

    const holdExpiresAtMs = booking.holdExpiresAt ? new Date(booking.holdExpiresAt).getTime() : 0;
    const holdRemainingSec = Math.max(0, Math.floor((holdExpiresAtMs - Date.now()) / 1000));
    const isConfirmed =
      booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED;
    const isExpired = !isConfirmed && holdRemainingSec <= 0 && holdExpiresAtMs > 0;

    const targetRedirect = redirectUrl || `turfhub-player://bookings/${bookingId}`;
    const targetUrlWithSep = targetRedirect.includes('?')
      ? `${targetRedirect}&`
      : `${targetRedirect}?`;

    if (isConfirmed) {
      return this.renderHtmlMessage(
        'Booking Confirmed!',
        `Your slot is locked in. Match Pass Code: <strong>${booking.bookingCode}</strong>`,
        '#10B981',
        `${targetUrlWithSep}status=success&code=${booking.bookingCode}`,
        'Return to TurfHub App',
      );
    }

    if (isExpired) {
      return this.renderHtmlMessage(
        'Slot Hold Expired',
        'The 10-minute hold window for this slot has expired. Please select a slot again in the app.',
        '#EF4444',
        `${targetUrlWithSep}status=expired`,
        'Return to TurfHub App',
      );
    }

    const addOnsHtml = (booking.addOns || [])
      .map(
        (a: any) =>
          `<div class="bill-row"><span>${a.name} (x${a.quantity || 1})</span><span>₹${((a.pricePaise * (a.quantity || 1)) / 100).toLocaleString('en-IN')}</span></div>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>TurfHub Secure Checkout - ${booking.bookingCode}</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0B0F19;
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .checkout-card {
      background: #111827;
      border: 1px solid #1F2937;
      border-radius: 20px;
      width: 100%;
      max-width: 440px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.5);
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, #064E3B 0%, #065F46 100%);
      padding: 24px 20px;
      text-align: center;
      border-bottom: 1px solid rgba(16, 185, 129, 0.2);
    }
    .brand { font-size: 13px; font-weight: 800; letter-spacing: 2px; color: #6EE7B7; text-transform: uppercase; }
    .title { font-size: 22px; font-weight: 800; margin-top: 4px; color: #FFFFFF; }
    .content { padding: 20px; }
    .info-box {
      background: #1F2937;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 16px;
    }
    .venue-name { font-size: 16px; font-weight: 700; color: #FFFFFF; }
    .ground-time { font-size: 13px; color: #9CA3AF; margin-top: 4px; }
    .timer-pill {
      display: inline-flex;
      align-items: center;
      background: rgba(245, 158, 11, 0.15);
      border: 1px solid rgba(245, 158, 11, 0.4);
      color: #FBBF24;
      font-size: 12px;
      font-weight: 600;
      padding: 4px 10px;
      border-radius: 20px;
      margin-top: 10px;
    }
    .bill-section {
      background: #1F2937;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 20px;
    }
    .bill-row {
      display: flex;
      justify-content: space-between;
      font-size: 14px;
      color: #9CA3AF;
      margin-bottom: 8px;
    }
    .bill-divider { height: 1px; background: #374151; margin: 10px 0; }
    .total-row {
      display: flex;
      justify-content: space-between;
      font-size: 18px;
      font-weight: 800;
      color: #10B981;
    }
    .btn {
      display: block;
      width: 100%;
      padding: 15px;
      border-radius: 12px;
      font-size: 15px;
      font-weight: 700;
      text-align: center;
      cursor: pointer;
      text-decoration: none;
      border: none;
      transition: all 0.2s;
    }
    .btn-rzp {
      background: #10B981;
      color: #FFFFFF;
      box-shadow: 0 4px 14px rgba(16, 185, 129, 0.4);
      margin-bottom: 10px;
    }
    .btn-rzp:hover { background: #059669; }
    .btn-test {
      background: transparent;
      border: 1px solid #374151;
      color: #9CA3AF;
      margin-bottom: 10px;
      font-size: 13px;
    }
    .btn-test:hover { border-color: #6EE7B7; color: #6EE7B7; }
    .btn-cancel {
      background: transparent;
      color: #6B7280;
      font-size: 13px;
      padding: 10px;
    }
    .status-banner {
      display: none;
      padding: 12px;
      border-radius: 8px;
      text-align: center;
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 14px;
    }
    .badge-upi {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-size: 11px;
      color: #9CA3AF;
      margin-top: 14px;
    }
  </style>
</head>
<body>
  <div class="checkout-card">
    <div class="header">
      <div class="brand">TURFHUB INDIA</div>
      <div class="title">Secure Checkout</div>
    </div>
    <div class="content">
      <div id="statusBanner" class="status-banner"></div>

      <div class="info-box">
        <div class="venue-name">${venueName}</div>
        <div class="ground-time">${groundName} &bull; ${dateFormatted}</div>
        <div class="ground-time" style="color: #6EE7B7; font-weight: 600;">${slotTimeStr}</div>
        <div class="timer-pill" id="holdTimer">Hold expires in --:--</div>
      </div>

      <div class="bill-section">
        <div class="bill-row">
          <span>Court Slot Fee</span>
          <span>₹${((booking.pricing?.subtotalPaise || totalPaise) / 100).toLocaleString('en-IN')}</span>
        </div>
        ${addOnsHtml}
        ${
          booking.pricing?.discountPaise
            ? `<div class="bill-row" style="color: #10B981;"><span>Coupon Discount</span><span>-₹${(booking.pricing.discountPaise / 100).toLocaleString('en-IN')}</span></div>`
            : ''
        }
        <div class="bill-divider"></div>
        <div class="total-row">
          <span>Total Payable</span>
          <span>₹${totalRupees}</span>
        </div>
      </div>

      <button id="rzpBtn" class="btn btn-rzp" onclick="payWithRazorpay()">
        Pay ₹${totalRupees} with Razorpay
      </button>

      <button id="testBtn" class="btn btn-test" onclick="payTestSandbox()">
        ⚡ Instant Sandbox Payment (Test Mode)
      </button>

      <a href="${targetUrlWithSep}status=cancelled" class="btn btn-cancel">
        Cancel &amp; Return to TurfHub App
      </a>

      <div class="badge-upi">
        <span>🔒 256-bit SSL</span> &bull; <span>UPI &bull; Cards &bull; NetBanking</span>
      </div>
    </div>
  </div>

  <script>
    var remainingSeconds = ${holdRemainingSec};
    var timerEl = document.getElementById('holdTimer');
    var statusBanner = document.getElementById('statusBanner');
    var rzpBtn = document.getElementById('rzpBtn');
    var testBtn = document.getElementById('testBtn');

    function updateTimer() {
      if (remainingSeconds <= 0) {
        timerEl.innerText = "Hold expired";
        timerEl.style.color = "#EF4444";
        timerEl.style.background = "rgba(239, 68, 68, 0.15)";
        rzpBtn.disabled = true;
        rzpBtn.style.opacity = '0.5';
        return;
      }
      var m = Math.floor(remainingSeconds / 60);
      var s = remainingSeconds % 60;
      timerEl.innerText = "Hold expires in " + (m < 10 ? '0' : '') + m + ":" + (s < 10 ? '0' : '') + s;
      remainingSeconds--;
    }
    setInterval(updateTimer, 1000);
    updateTimer();

    function showStatus(text, bg, color) {
      statusBanner.style.display = 'block';
      statusBanner.style.background = bg;
      statusBanner.style.color = color;
      statusBanner.innerHTML = text;
    }

    function handlePaymentSuccess(bookingCode) {
      var code = bookingCode || '${booking.bookingCode}';
      var finalUrl = "${targetUrlWithSep}status=success&code=" + encodeURIComponent(code);
      var contentEl = document.querySelector('.content');
      if (contentEl) {
        contentEl.innerHTML = '<div style="text-align: center; padding: 24px 10px;">' +
          '<div style="width: 72px; height: 72px; background: rgba(16, 185, 129, 0.2); border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 16px; border: 2px solid #10B981;">' +
            '<span style="font-size: 38px; color: #10B981;">✓</span>' +
          '</div>' +
          '<h2 style="color: #10B981; font-size: 22px; font-weight: 800; margin-bottom: 6px;">Payment Successful!</h2>' +
          '<p style="color: #FFFFFF; font-size: 16px; font-weight: 700; margin-bottom: 4px;">Pass Code: ' + code + '</p>' +
          '<p style="color: #9CA3AF; font-size: 14px; margin-bottom: 24px;">Your slot is locked in. Returning to TurfHub app...</p>' +
          '<a id="autoReturnAppBtn" href="' + finalUrl + '" class="btn" style="background: #10B981; color: #FFFFFF; font-size: 16px; font-weight: 800; padding: 16px; border-radius: 14px; text-decoration: none; box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4); display: block;">' +
            '👉 Tap to Open Match Pass in App' +
          '</a>' +
        '</div>';
      }

      try {
        var btn = document.getElementById('autoReturnAppBtn');
        if (btn) btn.click();
      } catch (e) {}

      try {
        window.location.replace(finalUrl);
      } catch (e) {}

      try {
        var intentUrl = "intent://bookings/${bookingId}?status=success&code=" + encodeURIComponent(code) + "#Intent;scheme=turfhub-player;package=com.turfhub.com;end";
        setTimeout(function() {
          try { window.location.href = intentUrl; } catch (e) {}
        }, 500);
      } catch (e) {}
    }

    function payWithRazorpay() {
      if (typeof Razorpay === 'undefined') {
        showStatus('Razorpay script loading failed. Please use Sandbox Test mode.', '#EF444422', '#EF4444');
        return;
      }

      var key = "${keyId}";
      if (!key || key === 'rzp_test_placeholder') {
        payTestSandbox();
        return;
      }

      var options = {
        key: key,
        amount: ${totalPaise},
        currency: "INR",
        name: "TurfHub",
        description: "${groundName} (${slotTimeStr})",
        order_id: "${gatewayOrderId}",
        prefill: {
          name: "${customerName}",
          contact: "${customerPhone}",
          email: "${customerEmail}"
        },
        theme: { color: "#10B981" },
        modal: {
          ondismiss: function() {
            showStatus('Payment cancelled. You can retry before your hold expires.', '#374151', '#9CA3AF');
          }
        },
        handler: function(response) {
          showStatus('Verifying payment &amp; confirming booking...', '#064E3B', '#6EE7B7');
          rzpBtn.disabled = true;
          testBtn.disabled = true;

          fetch('/v1/bookings/${bookingId}/payment/sync-public', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpayPaymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              razorpaySignature: response.razorpay_signature
            })
          })
          .then(function(res) { return res.json(); })
          .then(function(data) {
            if (data.isConfirmed || data.status === 'CONFIRMED') {
              handlePaymentSuccess(data.bookingCode);
            } else {
              showStatus('Payment received but verification pending. Please check app.', '#F59E0B22', '#FBBF24');
            }
          })
          .catch(function(err) {
            showStatus('Error confirming booking. Please return to app.', '#EF444422', '#EF4444');
          });
        }
      };

      try {
        var rzpInstance = new Razorpay(options);
        rzpInstance.on('payment.failed', function(resp) {
          showStatus('Payment failed: ' + (resp.error ? resp.error.description : 'Failed'), '#EF444422', '#EF4444');
        });
        rzpInstance.open();
      } catch (e) {
        showStatus('Error launching Razorpay: ' + e.message, '#EF444422', '#EF4444');
      }
    }

    function payTestSandbox() {
      showStatus('Processing sandbox test payment...', '#064E3B', '#6EE7B7');
      rzpBtn.disabled = true;
      testBtn.disabled = true;

      fetch('/v1/bookings/${bookingId}/payment/sync-public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpayPaymentId: 'pay_mock_' + Date.now(),
          razorpayOrderId: '${gatewayOrderId}',
          signature: 'dev_sandbox_signature'
        })
      })
      .then(function(res) { return res.json(); })
      .then(function(data) {
        handlePaymentSuccess(data.bookingCode);
      })
      .catch(function() {
        showStatus('Error processing sandbox test payment.', '#EF444422', '#EF4444');
        rzpBtn.disabled = false;
        testBtn.disabled = false;
      });
    }

    // Auto-launch if key configured
    window.addEventListener('DOMContentLoaded', function() {
      var key = "${keyId}";
      if (key && key !== 'rzp_test_placeholder') {
        setTimeout(payWithRazorpay, 600);
      }
    });
  </script>
</body>
</html>`;
  }

  private renderHtmlMessage(
    title: string,
    message: string,
    accentColor: string,
    actionUrl?: string,
    actionLabel?: string,
  ): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} - TurfHub</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0B0F19;
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      text-align: center;
    }
    .card {
      background: #111827;
      border: 1px solid #1F2937;
      border-radius: 20px;
      padding: 36px 24px;
      max-width: 400px;
      width: 100%;
    }
    .title { font-size: 24px; font-weight: 800; color: ${accentColor}; margin-bottom: 12px; }
    .msg { font-size: 15px; color: #9CA3AF; line-height: 1.5; margin-bottom: 24px; }
    .btn {
      display: inline-block;
      background: ${accentColor};
      color: #FFFFFF;
      font-weight: 700;
      font-size: 15px;
      padding: 14px 24px;
      border-radius: 12px;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="title">${title}</div>
    <div class="msg">${message}</div>
    ${actionUrl ? `<a href="${actionUrl}" class="btn">${actionLabel || 'Open App'}</a>` : ''}
  </div>
  ${actionUrl ? `<script>setTimeout(function(){ window.location.href = "${actionUrl}"; }, 2000);</script>` : ''}
</body>
</html>`;
  }

  /**
   * 12. UPDATE SQUAD ROSTER: PATCH /v1/bookings/:id/players
   */
  async updatePlayerRoster(
    userId: string,
    bookingId: string,
    dto: UpdatePlayersDto,
  ): Promise<BookingDocument> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot update players for another user booking',
      });
    }

    if (dto.players) {
      booking.players = dto.players as any;
    }
    if (dto.teamName !== undefined) {
      booking.teamName = dto.teamName;
    }

    await booking.save();

    if (
      dto.players &&
      dto.players.length > 0 &&
      (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED)
    ) {
      this.stateMachine.emitPlayersUpdated?.(booking._id.toString());
    }

    return booking;
  }

  /**
   * 13. SEND WHATSAPP MATCH PASS: POST /v1/bookings/:id/send-whatsapp
   */
  async sendWhatsAppPass(
    userId: string,
    bookingId: string,
  ): Promise<{ success: boolean; message: string; bookingCode: string }> {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });

    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    // Verify ownership
    const isOwner = booking.userId?.toString() === userId || booking.customer?.phone === userId;
    if (!isOwner) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot access match pass for another user',
      });
    }

    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.COMPLETED) {
      throw new BadRequestException({
        code: 'INVALID_BOOKING_STATUS',
        message: 'Match pass is only available for confirmed or active bookings',
      });
    }

    if (!this.notificationService) {
      throw new BadRequestException({
        code: 'NOTIFICATIONS_UNAVAILABLE',
        message: 'Notification service is temporarily unavailable',
      });
    }

    const bookingAny = booking as any;
    const startTime = booking.startTime ? new Date(booking.startTime) : new Date();
    const dateStr = startTime.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
    const timeStr = startTime.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
    });
    const totalRupees = ((booking.pricing?.totalPaise || 0) / 100).toFixed(0);

    const targetPhone = booking.customer?.phone;
    if (!targetPhone) {
      throw new BadRequestException({
        code: 'MISSING_CUSTOMER_PHONE',
        message: 'No contact phone number associated with this booking to send WhatsApp pass',
      });
    }

    await this.notificationService.dispatch({
      eventKey: 'booking.confirmed.player',
      recipientUserId: booking.userId?.toString(),
      recipientPhone: targetPhone,
      templateKey: 'booking_confirmed_player',
      channelsOverride: [NotificationChannel.WHATSAPP],
      dedupeKey: `notif_bk_pass_manual_${booking._id}_${Date.now()}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        bookingId: booking._id.toString(),
        venueId: booking.venueId?.toString(),
        bookingCode: booking.bookingCode,
        venueName: bookingAny.venueName || 'Turf Arena',
        groundName: bookingAny.groundName || 'Main Pitch',
        date: dateStr,
        time: timeStr,
        totalRupees,
        sport: bookingAny.sport || 'Sports',
        customerPhone: targetPhone,
      },
    });

    return {
      success: true,
      message: 'Booking pass sent to WhatsApp successfully',
      bookingCode: booking.bookingCode,
    };
  }
}
