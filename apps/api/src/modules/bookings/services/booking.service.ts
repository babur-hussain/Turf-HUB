import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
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
  RefundStatus,
  BOOKING_ADDONS_CATALOG,
  CouponDiscountType,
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
import { Coupon, CouponDocument } from '../../pricing/schemas/coupon.schema';
import { SlotRepository } from '../../availability/repositories/slot.repository';
import { BookingQuoteService } from '../../availability/services/booking-quote.service';
import { BookingStateMachine } from './booking-state-machine.service';
import { BookingCheckinService } from './booking-checkin.service';
import { CheckoutTokenService } from './checkout-token.service';
import { escapeRegex } from '../../../common/utils/regex.util';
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
    @Optional()
    private readonly checkoutTokenService?: CheckoutTokenService,
    @Optional()
    @InjectModel(Coupon.name)
    private readonly couponModel?: Model<CouponDocument>,
  ) {}

  private isMockModeActive(): boolean {
    if (process.env.NODE_ENV !== 'test') {
      return false;
    }
    if (
      process.env.PAYMENTS_MODE === 'razorpay' ||
      process.env.RAZORPAY_MODE === 'live' ||
      process.env.RAZORPAY_MODE === 'test'
    ) {
      return false;
    }
    const mode = this.paymentGateway.getMode?.();
    return mode === 'mock';
  }

  private escapeHtml(value: unknown): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private sanitizeRedirectUrl(rawUrl: string | undefined, bookingId: string): string {
    const fallback = `turfhub-player://bookings/${bookingId}`;
    if (!rawUrl || typeof rawUrl !== 'string') {
      return fallback;
    }
    try {
      const parsed = new URL(rawUrl);
      const allowedCustomSchemes = new Set(['turfhub-player:', 'turfhub:', 'exp:', 'exps:']);
      if (allowedCustomSchemes.has(parsed.protocol)) {
        return rawUrl;
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const webAppUrl = process.env.WEB_APP_URL;
        if (webAppUrl) {
          const allowedOrigin = new URL(webAppUrl).origin;
          if (parsed.origin === allowedOrigin) {
            return rawUrl;
          }
        }
        if (
          process.env.NODE_ENV !== 'production' &&
          (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
        ) {
          return rawUrl;
        }
      }
    } catch {
      // Invalid URL syntax falls through to default
    }
    return fallback;
  }

  private issueCheckoutToken(
    bookingId: string,
    userId: string,
    orderId: string,
  ): string | undefined {
    return this.checkoutTokenService?.signToken(
      { bookingId, userId, orderId },
      this.SLOT_HOLD_SECONDS + 300,
    );
  }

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
    gateway: string;
    checkoutToken?: string;
  }> {
    const userOid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(userOid);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    // 0. Service-level idempotency replay check (protects even on retries bypassing interceptor)
    if (idempotencyKey) {
      const existingBooking = await this.bookingModel.findOne(
        { userId: userOid, idempotencyKey },
        null,
        { bypassTenantGuard: true } as any,
      );
      if (existingBooking) {
        const existingPayment = existingBooking.paymentId
          ? await this.paymentModel.findById(existingBooking.paymentId, null, {
              bypassTenantGuard: true,
            })
          : null;
        const existingOrderId = existingPayment?.gatewayOrderId || '';
        const isMock = this.isMockModeActive();
        return {
          bookingId: existingBooking._id.toString(),
          bookingCode: existingBooking.bookingCode,
          holdExpiresAt:
            existingBooking.holdExpiresAt || new Date(Date.now() + this.SLOT_HOLD_SECONDS * 1000),
          totalPaise: existingBooking.pricing.totalPaise,
          gatewayOrderId: existingOrderId,
          razorpayKeyId: this.paymentGateway.getKeyId?.() || '',
          gateway: isMock ? 'MOCK' : 'RAZORPAY',
          checkoutToken: existingOrderId
            ? this.issueCheckoutToken(existingBooking._id.toString(), userId, existingOrderId)
            : undefined,
        };
      }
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

    // 4. Validate slot count (honors ground maxBookingSlots and custom session durations up to 16 slots)
    const baseDuration = ground.slotDurationMinutes || 60;
    const maxSessionSlots = (ground.allowedSessionDurations || []).reduce(
      (maxS, d) => Math.max(maxS, Math.ceil(d / baseDuration)),
      1,
    );
    const maxAllowedSlots = Math.min(24, Math.max(6, ground.maxBookingSlots ?? 6, maxSessionSlots));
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

    // 7b. Authoritative AddOns Pricing from Server Catalog (never trust client pricePaise)
    const resolvedAddOns: Array<{
      id: string;
      name: string;
      pricePaise: number;
      quantity: number;
    }> = [];
    for (const reqAddon of dto.addOns || []) {
      const catalogItem = BOOKING_ADDONS_CATALOG[reqAddon.id];
      if (!catalogItem) {
        throw new BadRequestException({
          code: 'INVALID_ADDON',
          message: `Add-on item '${reqAddon.id}' is not supported by platform catalog.`,
        });
      }
      if (reqAddon.pricePaise !== undefined && reqAddon.pricePaise !== catalogItem.pricePaise) {
        this.logger.warn(
          `SECURITY ALERT: Client add-on price tampering detected for user ${userId} item '${reqAddon.id}': submitted=${reqAddon.pricePaise}, authoritative=${catalogItem.pricePaise}`,
        );
        throw new BadRequestException({
          code: 'PRICE_TAMPERING_DETECTED',
          message: `Add-on price mismatch detected for '${catalogItem.name}'.`,
        });
      }
      const quantity = Math.max(1, Math.min(20, Math.floor(Number(reqAddon.quantity) || 1)));
      resolvedAddOns.push({
        id: catalogItem.id,
        name: catalogItem.name,
        pricePaise: catalogItem.pricePaise,
        quantity,
      });
    }

    const addOnsTotalPaise = resolvedAddOns.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0);
    const grossPaise = quote.totalPaise + addOnsTotalPaise;

    // 7c. DB-Backed Single-Use & Eligibility-Checked Coupon Validation (no hardcoded promos)
    let discountPaise = 0;
    let appliedCoupon: CouponDocument | null = null;
    let normalizedCouponCode: string | undefined;

    if (dto.couponCode && dto.couponCode.trim().length > 0) {
      normalizedCouponCode = dto.couponCode.toUpperCase().trim();
      appliedCoupon = this.couponModel
        ? await this.couponModel
            .findOne({ code: normalizedCouponCode, tenantId: ground.tenantId, active: true })
            .setOptions({ bypassTenantGuard: true } as any)
            .exec()
        : null;

      if (!appliedCoupon) {
        throw new BadRequestException({
          code: 'COUPON_INVALID',
          message: `Coupon '${normalizedCouponCode}' is invalid or unavailable for this venue.`,
        });
      }

      if (now < appliedCoupon.validFrom || now > appliedCoupon.validTo) {
        throw new BadRequestException({
          code: 'COUPON_EXPIRED',
          message: 'This coupon has expired.',
        });
      }

      if (appliedCoupon.usedCount >= appliedCoupon.usageLimit) {
        throw new ConflictException({
          code: 'COUPON_USAGE_LIMIT_REACHED',
          message: 'This coupon has reached its maximum usage limit.',
        });
      }

      if (grossPaise < appliedCoupon.minOrderPaise) {
        throw new BadRequestException({
          code: 'MIN_ORDER_NOT_MET',
          message: `Minimum booking amount of ₹${Math.round(appliedCoupon.minOrderPaise / 100)} required.`,
        });
      }

      if (appliedCoupon.firstMatchOnly) {
        const priorBookings = await this.bookingModel.countDocuments(
          {
            userId: userOid,
            status: {
              $in: [
                BookingStatus.PENDING_PAYMENT,
                BookingStatus.CONFIRMED,
                BookingStatus.COMPLETED,
                BookingStatus.NO_SHOW,
              ],
            },
          },
          { bypassTenantGuard: true } as any,
        );
        if (priorBookings > 0) {
          throw new BadRequestException({
            code: 'COUPON_FIRST_MATCH_ONLY',
            message: 'This coupon is valid only on your first match booking.',
          });
        }
      }

      const perUserCap = appliedCoupon.perUserLimit || 1;
      const userRedemptions = await this.bookingModel.countDocuments(
        {
          userId: userOid,
          couponCode: normalizedCouponCode,
          status: {
            $in: [
              BookingStatus.PENDING_PAYMENT,
              BookingStatus.CONFIRMED,
              BookingStatus.COMPLETED,
              BookingStatus.NO_SHOW,
            ],
          },
        },
        { bypassTenantGuard: true } as any,
      );
      if (userRedemptions >= perUserCap) {
        throw new BadRequestException({
          code: 'COUPON_USER_LIMIT_REACHED',
          message: 'You have already redeemed this coupon the maximum allowed times.',
        });
      }

      let rawDiscount = 0;
      if (appliedCoupon.discountType === CouponDiscountType.FLAT_PAISE) {
        rawDiscount = Math.min(appliedCoupon.discountValue, grossPaise);
      } else if (appliedCoupon.discountType === CouponDiscountType.PERCENTAGE) {
        rawDiscount = Math.round((grossPaise * appliedCoupon.discountValue) / 100);
        if (appliedCoupon.maxDiscountPaise && appliedCoupon.maxDiscountPaise > 0) {
          rawDiscount = Math.min(rawDiscount, appliedCoupon.maxDiscountPaise);
        }
      }

      // Razorpay orders require minimum 100 paise (₹1) payable
      discountPaise = grossPaise > 100 ? Math.min(rawDiscount, grossPaise - 100) : 0;
    }

    const calculatedTotalPaise = Math.max(100, grossPaise - discountPaise);
    const effectivePlatformFeePaise =
      addOnsTotalPaise === 0 && discountPaise === 0
        ? quote.platformFeePaise
        : calcPlatformFee(calculatedTotalPaise, quote.commissionBps);
    const effectiveOwnerAmountPaise =
      addOnsTotalPaise === 0 && discountPaise === 0
        ? quote.ownerAmountPaise
        : calculatedTotalPaise - effectivePlatformFeePaise;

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

    // 8. Atomic DB Transaction FIRST: Hold slots + Create Booking + Create pending Payment
    // Gateway HTTP call runs OUTSIDE the MongoDB transaction to avoid holding locks over network latency
    const { bookingDoc, paymentDoc } = await withTransaction(this.connection, async session => {
      await this.slotRepo.holdSlots(
        slotIdStrings,
        userId,
        this.SLOT_HOLD_SECONDS,
        ground.tenantId,
        session,
      );

      let bookingCode = generateBookingCode();
      for (let attempt = 0; attempt < 5; attempt++) {
        const existingCode = await this.bookingModel.findOne({ bookingCode }, null, {
          session,
          bypassTenantGuard: true,
        } as any);
        if (!existingCode) break;
        bookingCode = generateBookingCode();
      }

      if (appliedCoupon && this.couponModel) {
        const incremented = await this.couponModel.findOneAndUpdate(
          {
            _id: appliedCoupon._id,
            usedCount: { $lt: appliedCoupon.usageLimit },
          },
          {
            $inc: { usedCount: 1 },
            $addToSet: { redeemedByUserIds: userOid },
          },
          { session, new: true, bypassTenantGuard: true } as any,
        );
        if (!incremented) {
          throw new ConflictException({
            code: 'COUPON_USAGE_LIMIT_REACHED',
            message: 'Coupon limit exhausted concurrently.',
          });
        }
      }

      const newBooking = new this.bookingModel({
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
          packageDiscountPaise: quote.packageDiscountPaise || 0,
          totalPaise: calculatedTotalPaise,
          platformFeePaise: effectivePlatformFeePaise,
          gatewayFeePaise: 0,
          ownerAmountPaise: effectiveOwnerAmountPaise,
          commissionBpsApplied: quote.commissionBps,
          ...(quote.pricingBreakdownSnapshot
            ? { pricingBreakdownSnapshot: quote.pricingBreakdownSnapshot }
            : {}),
          ...(appliedCoupon ? { couponId: appliedCoupon._id as Types.ObjectId } : {}),
        },
        customer,
        idempotencyKey,
        holdExpiresAt,
        cancellationPolicySnapshot: quote.cancellationPolicy,
        reminders: { sent120m: false, sent30m: false },
        notes: dto.notes,
        couponCode: normalizedCouponCode,
        teamName: dto.teamName,
        addOns: resolvedAddOns,
        players: dto.players || [],
        splitBill: Boolean(dto.splitBill),
      });

      await newBooking.save({ session });

      const newPayment = new this.paymentModel({
        tenantId: ground.tenantId,
        bookingId: newBooking._id,
        userId: userOid,
        gatewayOrderId: `pending_${newBooking._id.toString()}`,
        amountPaise: calculatedTotalPaise,
        status: 'CREATED',
      });
      await newPayment.save({ session });

      newBooking.paymentId = newPayment._id as Types.ObjectId;
      await newBooking.save({ session });

      return { bookingDoc: newBooking, paymentDoc: newPayment };
    });

    // 9. Create payment gateway order outside transaction (with compensating slot release on failure)
    let gatewayOrder;
    try {
      gatewayOrder = await this.paymentGateway.createOrder({
        amountPaise: calculatedTotalPaise,
        currency: 'INR',
        receipt: bookingDoc._id.toString(),
        notes: {
          bookingId: bookingDoc._id.toString(),
          bookingCode: bookingDoc.bookingCode,
          tenantId: ground.tenantId.toString(),
        },
      });
    } catch (err: any) {
      this.logger.error(
        `Failed to create gateway order for booking ${bookingDoc._id}: ${err.message}. Releasing held slots.`,
      );
      await this.failBookingPayment(
        bookingDoc._id.toString(),
        'GATEWAY_ORDER_CREATION_FAILED',
      ).catch(compErr =>
        this.logger.error(`Compensating release failed for ${bookingDoc._id}: ${compErr.message}`),
      );
      if (appliedCoupon && this.couponModel) {
        await this.couponModel
          .updateOne(
            { _id: appliedCoupon._id, usedCount: { $gt: 0 } },
            { $inc: { usedCount: -1 } },
            { bypassTenantGuard: true } as any,
          )
          .catch(() => {});
      }
      const errCode = err.response?.code || err.code;
      if (errCode === 'PAYMENT_PROVIDER_UNAVAILABLE' || errCode === 'PAYMENTS_DISABLED') {
        throw err;
      }
      throw new BadRequestException({
        code: 'PAYMENT_GATEWAY_ERROR',
        message: 'Unable to initiate payment with gateway. Please try again.',
      });
    }

    // Attach real gatewayOrderId to Payment doc (retry once if transient DB hiccup)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.paymentModel.updateOne(
          { _id: paymentDoc._id },
          { $set: { gatewayOrderId: gatewayOrder.orderId } },
          { bypassTenantGuard: true } as any,
        );
        break;
      } catch (dbErr: any) {
        if (attempt === 1) {
          this.logger.error(
            `Failed to persist gatewayOrderId ${gatewayOrder.orderId} for booking ${bookingDoc._id}: ${dbErr.message}`,
          );
          throw dbErr;
        }
      }
    }

    this.stateMachine.emitTransitionEvent(bookingDoc);
    const isMock = this.isMockModeActive();
    const bookingIdStr = bookingDoc._id.toString();

    return {
      bookingId: bookingIdStr,
      bookingCode: bookingDoc.bookingCode,
      holdExpiresAt,
      totalPaise: calculatedTotalPaise,
      gatewayOrderId: gatewayOrder.orderId,
      razorpayKeyId: gatewayOrder.keyId,
      gateway: isMock ? 'MOCK' : 'RAZORPAY',
      checkoutToken: this.issueCheckoutToken(bookingIdStr, userId, gatewayOrder.orderId),
    };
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

      const recoveryReason =
        currentBooking.status === BookingStatus.EXPIRED ||
        currentBooking.status === BookingStatus.CANCELLED
          ? 'PAYMENT_CAPTURE_RECOVERY: Payment captured successfully'
          : 'Payment captured successfully';

      // Transition state
      this.stateMachine.transition(
        currentBooking,
        BookingStatus.CONFIRMED,
        { role: 'SYSTEM', userId: currentBooking.userId },
        recoveryReason,
      );

      // Confirm slots with ownership/availability guard
      await this.slotRepo.confirmSlots(
        currentBooking.slotIds,
        currentBooking._id,
        session,
        currentBooking.tenantId,
        {
          heldByUserId: currentBooking.userId,
          allowExpiredOrAvailable: true,
        },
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

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId, {
        heldByUserId: currentBooking.userId,
        bookingId: currentBooking._id,
      });
      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });
  }

  /**
   * 4. EXPIRE BOOKING (hold timeout)
   * Checks gateway order payments first so a captured payment is never lost on hold timeout.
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

    // Safety check: query Razorpay before expiring hold in case webhook/client sync was dropped
    if (booking.paymentId && this.paymentGateway.fetchOrderPayments && this.paymentCaptureService) {
      const payment = await this.paymentModel.findById(booking.paymentId, null, {
        bypassTenantGuard: true,
      });
      if (payment?.gatewayOrderId && !payment.gatewayOrderId.startsWith('pending_')) {
        try {
          const orderPayments = await this.paymentGateway.fetchOrderPayments(
            payment.gatewayOrderId,
          );
          const captured = orderPayments.find(p => p.status === 'captured');
          if (captured) {
            this.logger.warn(
              `Detected captured payment ${captured.paymentId} right before expiring booking ${bookingId}. Routing to capture recovery.`,
            );
            await this.paymentCaptureService.processPaymentCaptured({
              paymentId: captured.paymentId,
              orderId: captured.orderId || payment.gatewayOrderId,
            });
            const refreshed = await this.bookingModel.findById(bookingId, null, {
              bypassTenantGuard: true,
            });
            if (refreshed && refreshed.status !== BookingStatus.PENDING_PAYMENT) {
              return refreshed;
            }
          }
          const authorized = orderPayments.find(p => p.status === 'authorized');
          if (authorized && this.paymentGateway.capturePayment) {
            const capturedAuth = await this.paymentGateway.capturePayment(
              authorized.paymentId,
              authorized.amountPaise,
              authorized.currency,
            );
            if (capturedAuth.status === 'captured') {
              await this.paymentCaptureService.processPaymentCaptured({
                paymentId: capturedAuth.paymentId,
                orderId: capturedAuth.orderId || payment.gatewayOrderId,
              });
              const refreshed = await this.bookingModel.findById(bookingId, null, {
                bypassTenantGuard: true,
              });
              if (refreshed && refreshed.status !== BookingStatus.PENDING_PAYMENT) {
                return refreshed;
              }
            }
          }
        } catch (err: any) {
          this.logger.warn(
            `Gateway check before expiring booking ${bookingId} encountered error: ${err.message}`,
          );
        }
      }
    }

    return withTransaction(this.connection, async session => {
      const currentBooking = await this.bookingModel
        .findById(bookingId, null, { bypassTenantGuard: true })
        .session(session);
      if (!currentBooking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }

      if (currentBooking.status !== BookingStatus.PENDING_PAYMENT) {
        return currentBooking;
      }

      this.stateMachine.transition(
        currentBooking,
        BookingStatus.EXPIRED,
        { role: 'SYSTEM' },
        'Payment hold expired',
      );

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId, {
        heldByUserId: currentBooking.userId,
        bookingId: currentBooking._id,
      });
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

      // 1. Transition booking state (idempotent across concurrent calls / retries)
      if (currentBooking.status === BookingStatus.CANCELLED) {
        return currentBooking;
      }
      this.stateMachine.transition(
        currentBooking,
        BookingStatus.CANCELLED,
        { userId, role: 'PLAYER' },
        dto.reason || 'Cancelled by player',
      );

      // 2. Recalculate platform fee on retained amount only
      // Refunded amount carries zero platform fee
      const retainedPaise = calculation.retainedPaise;
      const commissionBps = currentBooking.pricing.commissionBpsApplied ?? 250;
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

      // 3. Release slots back to AVAILABLE with booking/hold ownership guard
      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId, {
        bookingId: currentBooking._id,
        heldByUserId: currentBooking.userId,
      });

      // 4. Durably queue Refund record inside cancellation transaction so no crash loses refund intent
      if (calculation.refundPaise > 0 && currentBooking.paymentId) {
        const existingRefund = await this.refundModel.findOne(
          { bookingId: currentBooking._id, paymentId: currentBooking.paymentId },
          null,
          { bypassTenantGuard: true, session } as any,
        );
        if (existingRefund) {
          currentBooking.refundId = existingRefund._id as Types.ObjectId;
        } else {
          const [queuedRefund] = await this.refundModel.create(
            [
              {
                tenantId: currentBooking.tenantId,
                bookingId: currentBooking._id,
                paymentId: currentBooking.paymentId,
                amountPaise: calculation.refundPaise,
                status: RefundStatus.PENDING,
                sagaStep: 'QUEUED_PLAYER_CANCEL',
                reason: dto.reason || 'Cancelled by player',
              },
            ],
            { session },
          );
          currentBooking.refundId = queuedRefund!._id as Types.ObjectId;
        }
      }

      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });

    // 5. Execute gateway refund saga after transaction commits cleanly; failures stay durably queued for retry
    if (calculation.refundPaise > 0 && updatedBooking.paymentId) {
      if (this.refundSagaService) {
        try {
          const sagaResult = await this.refundSagaService.executeRefundSaga({
            bookingId: updatedBooking._id.toString(),
            refundPaise: calculation.refundPaise,
            retainedPaise: calculation.retainedPaise,
            reason: dto.reason || 'Player cancellation',
            initiatedBy: 'PLAYER',
          });
          updatedBooking.refundId = sagaResult.refund._id as Types.ObjectId;
        } catch (err: any) {
          this.logger.error(
            `Refund execution deferred to background retry for booking ${bookingId}: ${err.message}`,
          );
          if (updatedBooking.refundId) {
            await this.refundModel
              .updateOne(
                { _id: updatedBooking.refundId },
                {
                  $set: {
                    error: {
                      code: 'REFUND_DEFERRED',
                      message: err.message,
                      at: new Date(),
                    },
                  },
                },
                { bypassTenantGuard: true } as any,
              )
              .catch(() => {});
          }
        }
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

          const refundDoc = updatedBooking.refundId
            ? await this.refundModel.findById(updatedBooking.refundId, null, {
                bypassTenantGuard: true,
              })
            : null;
          if (refundDoc) {
            refundDoc.gatewayRefundId = refundRes.refundId;
            refundDoc.status = RefundStatus.PROCESSED;
            refundDoc.sagaStep = 'COMPLETED';
            await refundDoc.save();
          } else {
            const created = new this.refundModel({
              tenantId: updatedBooking.tenantId,
              bookingId: updatedBooking._id,
              paymentId: payment._id,
              gatewayRefundId: refundRes.refundId,
              amountPaise: calculation.refundPaise,
              status: RefundStatus.PROCESSED,
              reason: dto.reason || 'Player cancellation',
            });
            await created.save();
            updatedBooking.refundId = created._id as Types.ObjectId;
            await this.bookingModel.updateOne(
              { _id: updatedBooking._id },
              { $set: { refundId: created._id } },
              { bypassTenantGuard: true } as any,
            );
          }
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

      if (currentBooking.status === BookingStatus.CANCELLED) {
        return currentBooking;
      }
      this.stateMachine.transition(
        currentBooking,
        BookingStatus.CANCELLED,
        actor as any,
        dto.reason,
      );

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

      await this.slotRepo.releaseSlots(currentBooking.slotIds, session, currentBooking.tenantId, {
        bookingId: currentBooking._id,
        heldByUserId: currentBooking.userId,
      });

      if (refundPaise > 0 && currentBooking.paymentId) {
        const existingRefund = await this.refundModel.findOne(
          { bookingId: currentBooking._id, paymentId: currentBooking.paymentId },
          null,
          { bypassTenantGuard: true, session } as any,
        );
        if (existingRefund) {
          currentBooking.refundId = existingRefund._id as Types.ObjectId;
        } else {
          const [queuedRefund] = await this.refundModel.create(
            [
              {
                tenantId: currentBooking.tenantId,
                bookingId: currentBooking._id,
                paymentId: currentBooking.paymentId,
                amountPaise: refundPaise,
                status: RefundStatus.PENDING,
                sagaStep: 'QUEUED_OWNER_CANCEL',
                reason: dto.reason,
              },
            ],
            { session },
          );
          currentBooking.refundId = queuedRefund!._id as Types.ObjectId;
        }
      }

      await currentBooking.save({ session });

      this.stateMachine.emitTransitionEvent(currentBooking);
      return currentBooking;
    });

    const refundPaise =
      updatedBooking.source === BookingSource.ONLINE ? updatedBooking.pricing.totalPaise : 0;
    if (refundPaise > 0 && updatedBooking.paymentId) {
      if (this.refundSagaService) {
        try {
          const sagaResult = await this.refundSagaService.executeRefundSaga({
            bookingId: updatedBooking._id.toString(),
            refundPaise,
            retainedPaise: 0,
            reason: dto.reason,
            initiatedBy: 'OWNER',
          });
          updatedBooking.refundId = sagaResult.refund._id as Types.ObjectId;
        } catch (err: any) {
          this.logger.error(
            `Owner cancel refund deferred to retry queue for booking ${bookingId}: ${err.message}`,
          );
          if (updatedBooking.refundId) {
            await this.refundModel
              .updateOne(
                { _id: updatedBooking.refundId },
                {
                  $set: {
                    error: {
                      code: 'REFUND_DEFERRED',
                      message: err.message,
                      at: new Date(),
                    },
                  },
                },
                { bypassTenantGuard: true } as any,
              )
              .catch(() => {});
          }
        }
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

          const existing = updatedBooking.refundId
            ? await this.refundModel.findById(updatedBooking.refundId, null, {
                bypassTenantGuard: true,
              })
            : null;
          if (existing) {
            existing.gatewayRefundId = refundRes.refundId;
            existing.status = RefundStatus.PROCESSED;
            existing.sagaStep = 'COMPLETED';
            await existing.save();
          } else {
            const refundDoc = new this.refundModel({
              tenantId: updatedBooking.tenantId,
              bookingId: updatedBooking._id,
              paymentId: payment._id,
              gatewayRefundId: refundRes.refundId,
              amountPaise: refundPaise,
              status: RefundStatus.PROCESSED,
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

    const isMock = this.isMockModeActive();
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
          method: payment.method || 'Razorpay UPI / Online',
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
    bookingObj.paymentMethod = paymentDetails?.method || 'Razorpay UPI / Online';
    bookingObj.venueName = venue?.name || bookingObj.venueName || 'Turf Venue';
    bookingObj.venueSlug = venue?.slug || bookingObj.venueSlug;
    bookingObj.locality = venue?.address?.line1 || venue?.address?.city || bookingObj.locality;
    bookingObj.groundName = ground?.name || bookingObj.groundName || 'Pitch 1';
    bookingObj.razorpayKeyId = this.paymentGateway?.getKeyId?.() || undefined;
    if (booking.status === BookingStatus.PENDING_PAYMENT && gatewayOrderId) {
      bookingObj.checkoutToken = this.issueCheckoutToken(bookingId, userId, gatewayOrderId);
    }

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
      const safeSearch = escapeRegex(query.search.trim().slice(0, 100));
      const searchRegex = new RegExp(safeSearch, 'i');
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
   * Strictly verifies Razorpay HMAC signature OR queries gateway order payments directly.
   * Mock bypasses are permanently forbidden when live/test Razorpay gateway is active.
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

    const expectedOrderId = payment.gatewayOrderId;
    let paymentId = dto.razorpayPaymentId || dto.paymentId || payment.gatewayPaymentId;
    const clientOrderId = dto.razorpayOrderId || dto.orderId || expectedOrderId;
    const signature = dto.razorpaySignature || dto.signature;
    const isMock = this.isMockModeActive();

    if (!isMock) {
      // Strictly reject any attempt to replay or forge pay_mock_* IDs outside local mock mode
      if (paymentId && paymentId.startsWith('pay_mock_')) {
        this.logger.warn(
          `SECURITY ALERT: Blocked mock payment sync attempt (${paymentId}) for booking ${bookingId} in live/test mode!`,
        );
        throw new ForbiddenException({
          code: 'MOCK_PAYMENT_FORBIDDEN',
          message: 'Mock payments are strictly disabled when Razorpay gateway is active.',
        });
      }

      if (paymentId) {
        if (clientOrderId && expectedOrderId && clientOrderId !== expectedOrderId) {
          throw new ForbiddenException({
            code: 'ORDER_ID_MISMATCH',
            message: 'Submitted payment order ID does not match booking order.',
          });
        }

        // If client provided checkout signature, verify HMAC-SHA256 strictly
        if (signature) {
          const validSig = this.paymentGateway.verifyPaymentSignature?.(
            expectedOrderId,
            paymentId,
            signature,
          );
          if (!validSig) {
            this.logger.warn(
              `SECURITY ALERT: Invalid Razorpay signature on booking ${bookingId} payment ${paymentId}`,
            );
            throw new ForbiddenException({
              code: 'INVALID_PAYMENT_SIGNATURE',
              message: 'Payment signature verification failed.',
            });
          }
        } else if (
          this.paymentGateway.fetchOrderPayments &&
          !expectedOrderId.startsWith('pending_')
        ) {
          // Unsigned sync request cannot claim an arbitrary paymentId — query authoritative order payments
          const orderPayments = await this.paymentGateway.fetchOrderPayments(expectedOrderId);
          const captured = orderPayments.find(p => p.status === 'captured');
          paymentId = captured?.paymentId;
        }
      } else if (
        this.paymentGateway.fetchOrderPayments &&
        !expectedOrderId.startsWith('pending_')
      ) {
        const orderPayments = await this.paymentGateway.fetchOrderPayments(expectedOrderId);
        const captured = orderPayments.find(p => p.status === 'captured');
        if (captured) {
          paymentId = captured.paymentId;
        } else {
          const authorized = orderPayments.find(p => p.status === 'authorized');
          if (authorized && this.paymentGateway.capturePayment) {
            const capRes = await this.paymentGateway.capturePayment(
              authorized.paymentId,
              authorized.amountPaise,
              authorized.currency,
            );
            if (capRes.status === 'captured') {
              paymentId = capRes.paymentId;
            }
          }
        }
      }
    } else if (paymentId && this.paymentGateway.setMockPayment) {
      // Dev/test mock mode only
      this.paymentGateway.setMockPayment(paymentId, {
        paymentId,
        orderId: expectedOrderId,
        amountPaise: booking.pricing.totalPaise,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
        feePaise: 0,
        taxPaise: 0,
        capturedAt: new Date(),
      });
    }

    if (paymentId && this.paymentCaptureService) {
      await this.paymentCaptureService.processPaymentCaptured({
        paymentId,
        orderId: expectedOrderId,
      });
    } else if (paymentId && isMock && booking.status === BookingStatus.PENDING_PAYMENT) {
      // Fallback for isolated unit tests without PaymentCaptureService
      await this.confirmBookingFromPayment(bookingId, { paymentId, method: 'upi' });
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
   * Protected by short-lived signed checkoutToken + strict gateway verification.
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
    if (this.checkoutTokenService) {
      this.checkoutTokenService.verifyToken(dto.checkoutToken, bookingId);
    } else if (process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_REQUIRED',
        message: 'Signed checkout session token is required.',
      });
    }

    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    return this.syncBookingPayment(booking.userId.toString(), bookingId, dto);
  }

  /**
   * 11c. SAFE CANCEL PENDING CHECKOUT: POST /v1/bookings/:id/cancel-pending
   * Always checks gateway order payments first so an in-flight/captured payment is never stranded.
   */
  async cancelPendingBooking(
    userId: string,
    bookingId: string,
    reason = 'USER_CANCELLED_CHECKOUT',
  ): Promise<{
    status: BookingStatus;
    bookingCode: string;
    outcome: 'CANCELLED' | 'ALREADY_CONFIRMED' | 'PAYMENT_IN_FLIGHT' | 'ALREADY_FINAL';
    message: string;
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
        message: 'Cannot cancel another user booking',
      });
    }

    if (booking.status === BookingStatus.CONFIRMED) {
      return {
        status: booking.status,
        bookingCode: booking.bookingCode,
        outcome: 'ALREADY_CONFIRMED',
        message: 'Payment already completed and your booking is confirmed.',
      };
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      return {
        status: booking.status,
        bookingCode: booking.bookingCode,
        outcome: 'ALREADY_FINAL',
        message: `Booking is already in ${booking.status} state.`,
      };
    }

    // Check Razorpay before releasing held slots in case user cancelled tab right after bank debit
    const payment = booking.paymentId
      ? await this.paymentModel.findById(booking.paymentId, null, { bypassTenantGuard: true })
      : null;

    if (
      payment?.gatewayOrderId &&
      !payment.gatewayOrderId.startsWith('pending_') &&
      this.paymentGateway.fetchOrderPayments
    ) {
      try {
        const orderPayments = await this.paymentGateway.fetchOrderPayments(payment.gatewayOrderId);
        const captured = orderPayments.find(p => p.status === 'captured');
        if (captured) {
          if (this.paymentCaptureService) {
            await this.paymentCaptureService.processPaymentCaptured({
              paymentId: captured.paymentId,
              orderId: captured.orderId || payment.gatewayOrderId,
            });
          } else {
            await this.confirmBookingFromPayment(bookingId, {
              paymentId: captured.paymentId,
              method: captured.method,
            });
          }
          const refreshed = await this.bookingModel.findById(bookingId, null, {
            bypassTenantGuard: true,
          });
          return {
            status: refreshed?.status || BookingStatus.CONFIRMED,
            bookingCode: booking.bookingCode,
            outcome: 'ALREADY_CONFIRMED',
            message: 'We detected your payment already succeeded! Your booking is confirmed.',
          };
        }

        const authorized = orderPayments.find(p => p.status === 'authorized');
        if (authorized) {
          return {
            status: booking.status,
            bookingCode: booking.bookingCode,
            outcome: 'PAYMENT_IN_FLIGHT',
            message:
              'A payment authorization is currently in progress with your bank. Please wait a moment while we finalize.',
          };
        }
      } catch (err: any) {
        this.logger.warn(
          `Gateway check during cancel-pending ${bookingId} failed: ${err.message}. Proceeding cautiously.`,
        );
      }
    }

    const cancelled = await this.failBookingPayment(bookingId, reason || 'USER_CANCELLED_CHECKOUT');
    if (payment) {
      await this.paymentModel.updateOne(
        { _id: payment._id, status: 'CREATED' },
        { $set: { status: 'FAILED' } },
        { bypassTenantGuard: true } as any,
      );
    }

    return {
      status: cancelled.status,
      bookingCode: cancelled.bookingCode,
      outcome: 'CANCELLED',
      message: 'Checkout cancelled and slot hold released.',
    };
  }

  async cancelPublicPendingBooking(bookingId: string, checkoutToken?: string, reason?: string) {
    if (this.checkoutTokenService) {
      this.checkoutTokenService.verifyToken(checkoutToken, bookingId);
    } else if (process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_REQUIRED',
        message: 'Signed checkout session token is required.',
      });
    }

    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    return this.cancelPendingBooking(booking.userId.toString(), bookingId, reason);
  }

  /**
   * 11d. LIVE PAYMENT & REFUND STATUS CHECK: GET /v1/bookings/:id/payment-status
   * Used when user reopens web tab or returns to mobile app after backgrounding/killing.
   */
  async getPaymentStatus(userId: string, bookingId: string, refreshFromGateway = true) {
    const booking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }
    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot access another user booking payment status',
      });
    }

    let payment = booking.paymentId
      ? await this.paymentModel.findById(booking.paymentId, null, { bypassTenantGuard: true })
      : null;

    // Query Razorpay order payments if booking is pending OR recently expired/cancelled (within 30m)
    const recentlyInactive =
      (booking.status === BookingStatus.EXPIRED || booking.status === BookingStatus.CANCELLED) &&
      booking.updatedAt &&
      Date.now() - new Date(booking.updatedAt).getTime() < 30 * 60 * 1000;

    if (
      refreshFromGateway &&
      (booking.status === BookingStatus.PENDING_PAYMENT || recentlyInactive) &&
      payment?.gatewayOrderId &&
      !payment.gatewayOrderId.startsWith('pending_') &&
      !this.isMockModeActive() &&
      this.paymentGateway.fetchOrderPayments &&
      this.paymentCaptureService
    ) {
      try {
        const orderPayments = await this.paymentGateway.fetchOrderPayments(payment.gatewayOrderId);
        const captured = orderPayments.find(p => p.status === 'captured');
        if (captured) {
          await this.paymentCaptureService.processPaymentCaptured({
            paymentId: captured.paymentId,
            orderId: captured.orderId || payment.gatewayOrderId,
          });
        } else {
          const authorized = orderPayments.find(p => p.status === 'authorized');
          if (
            authorized &&
            booking.status === BookingStatus.PENDING_PAYMENT &&
            this.paymentGateway.capturePayment
          ) {
            const cap = await this.paymentGateway.capturePayment(
              authorized.paymentId,
              authorized.amountPaise,
              authorized.currency,
            );
            if (cap.status === 'captured') {
              await this.paymentCaptureService.processPaymentCaptured({
                paymentId: cap.paymentId,
                orderId: cap.orderId || payment.gatewayOrderId,
              });
            }
          }
        }
      } catch (err: any) {
        this.logger.warn(`getPaymentStatus gateway refresh error for ${bookingId}: ${err.message}`);
      }
    }

    const freshBooking = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    });
    payment = freshBooking?.paymentId
      ? await this.paymentModel.findById(freshBooking.paymentId, null, { bypassTenantGuard: true })
      : null;

    const refund = freshBooking?.refundId
      ? await this.refundModel.findById(freshBooking.refundId, null, { bypassTenantGuard: true })
      : await this.refundModel.findOne({ bookingId: freshBooking?._id }, null, {
          bypassTenantGuard: true,
        } as any);

    const holdActive =
      freshBooking?.status === BookingStatus.PENDING_PAYMENT &&
      (!freshBooking.holdExpiresAt || new Date(freshBooking.holdExpiresAt).getTime() > Date.now());

    const checkoutToken =
      holdActive && payment?.gatewayOrderId
        ? this.issueCheckoutToken(bookingId, userId, payment.gatewayOrderId)
        : undefined;

    return {
      bookingId,
      bookingCode: freshBooking!.bookingCode,
      status: freshBooking!.status,
      isConfirmed: freshBooking!.status === BookingStatus.CONFIRMED,
      holdExpiresAt: freshBooking!.holdExpiresAt,
      holdActive,
      gatewayOrderId: payment?.gatewayOrderId,
      paymentStatus: payment?.status,
      paymentMethod: payment?.method,
      checkoutToken,
      cancellation: freshBooking!.cancellation,
      refund: refund
        ? {
            id: refund._id.toString(),
            status: refund.status,
            amountPaise: refund.amountPaise,
            arn: refund.arn,
            reason: refund.reason,
            updatedAt: refund.updatedAt,
          }
        : undefined,
    };
  }

  /**
   * 11e. HOSTED RAZORPAY CHECKOUT HTML: GET /v1/bookings/:id/checkout-page
   * Requires a valid signed checkoutToken, prevents HTML/JS XSS, sanitizes redirectUrl,
   * and omits sandbox test button completely in live/production environments.
   */
  async getCheckoutPageHtml(
    bookingId: string,
    redirectUrl?: string,
    checkoutToken?: string,
  ): Promise<string> {
    const safeRedirect = this.sanitizeRedirectUrl(redirectUrl, bookingId);
    const targetUrlWithSep = safeRedirect.includes('?') ? `${safeRedirect}&` : `${safeRedirect}?`;

    if (this.checkoutTokenService) {
      try {
        this.checkoutTokenService.verifyToken(checkoutToken, bookingId);
      } catch {
        return this.renderHtmlMessage(
          'Checkout Session Expired',
          'For your security, checkout links expire automatically. Please reopen payment from the TurfHub app.',
          '#EF4444',
          `${targetUrlWithSep}status=cancelled`,
          'Return to TurfHub App',
        );
      }
    } else if (process.env.NODE_ENV === 'production') {
      return this.renderHtmlMessage(
        'Security Verification Required',
        'Checkout token service unavailable. Please retry from the TurfHub app.',
        '#EF4444',
      );
    }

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
        : '';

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
      timeZone: 'Asia/Kolkata',
    });
    const startTimeFormatted = new Date(booking.startTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });
    const endTimeFormatted = new Date(booking.endTime).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    });
    const slotTimeStr = `${startTimeFormatted} - ${endTimeFormatted}`;

    const holdExpiresAtMs = booking.holdExpiresAt ? new Date(booking.holdExpiresAt).getTime() : 0;
    const holdRemainingSec = Math.max(0, Math.floor((holdExpiresAtMs - Date.now()) / 1000));
    const isConfirmed =
      booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED;
    const isCancelled = booking.status === BookingStatus.CANCELLED;
    const isExpired =
      !isConfirmed &&
      (booking.status === BookingStatus.EXPIRED || (holdRemainingSec <= 0 && holdExpiresAtMs > 0));

    if (isConfirmed) {
      return this.renderHtmlMessage(
        'Booking Confirmed!',
        `Your slot is locked in. Match Pass Code: <strong>${this.escapeHtml(booking.bookingCode)}</strong>`,
        '#10B981',
        `${targetUrlWithSep}status=success&code=${encodeURIComponent(booking.bookingCode)}`,
        'Return to TurfHub App',
      );
    }

    if (isCancelled) {
      return this.renderHtmlMessage(
        'Booking Cancelled',
        'This checkout session was cancelled and the slot hold has been released.',
        '#EF4444',
        `${targetUrlWithSep}status=cancelled`,
        'Return to TurfHub App',
      );
    }

    if (isExpired) {
      return this.renderHtmlMessage(
        'Slot Hold Expired',
        'The 10-minute hold window for this slot has expired. If payment was debited, it will auto-confirm or refund cleanly.',
        '#EF4444',
        `${targetUrlWithSep}status=expired`,
        'Return to TurfHub App',
      );
    }

    const addOnsHtml = (booking.addOns || [])
      .map(
        (a: any) =>
          `<div class="bill-row"><span>${this.escapeHtml(a.name)} (x${Number(a.quantity) || 1})</span><span>₹${(((Number(a.pricePaise) || 0) * (Number(a.quantity) || 1)) / 100).toLocaleString('en-IN')}</span></div>`,
      )
      .join('');

    const jsConfig = JSON.stringify({
      bookingId,
      bookingCode: booking.bookingCode,
      checkoutToken: checkoutToken || '',
      targetUrlWithSep,
      keyId,
      totalPaise,
      groundDescription: `${groundName} (${slotTimeStr})`,
      gatewayOrderId,
      customerName,
      customerPhone,
      customerEmail,
    }).replace(/</g, '\\u003c');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>TurfHub Secure Checkout - ${this.escapeHtml(booking.bookingCode)}</title>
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
      color: #9CA3AF;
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
        <div class="venue-name">${this.escapeHtml(venueName)}</div>
        <div class="ground-time">${this.escapeHtml(groundName)} &bull; ${this.escapeHtml(dateFormatted)}</div>
        <div class="ground-time" style="color: #6EE7B7; font-weight: 600;">${this.escapeHtml(slotTimeStr)}</div>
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
          <span>₹${this.escapeHtml(totalRupees)}</span>
        </div>
      </div>

      <button id="rzpBtn" class="btn btn-rzp" onclick="payWithRazorpay()">
        Pay ₹${this.escapeHtml(totalRupees)} with Razorpay
      </button>

      <button id="cancelBtn" class="btn btn-cancel" onclick="cancelCheckoutAndReturn()">
        Cancel Booking &amp; Release Slot
      </button>

      <div class="badge-upi">
        <span>🔒 256-bit SSL</span> &bull; <span>UPI &bull; Cards &bull; NetBanking</span>
      </div>
    </div>
  </div>

  <script>
    var CFG = ${jsConfig};
    var remainingSeconds = ${holdRemainingSec};
    var timerEl = document.getElementById('holdTimer');
    var statusBanner = document.getElementById('statusBanner');
    var rzpBtn = document.getElementById('rzpBtn');
    var cancelBtn = document.getElementById('cancelBtn');
    var paymentInProgress = false;

    window.addEventListener('beforeunload', function(e) {
      if (paymentInProgress) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    function updateTimer() {
      if (remainingSeconds <= 0) {
        timerEl.innerText = "Hold expired";
        timerEl.style.color = "#EF4444";
        timerEl.style.background = "rgba(239, 68, 68, 0.15)";
        if (rzpBtn) { rzpBtn.disabled = true; rzpBtn.style.opacity = '0.5'; }
        return;
      }
      var m = Math.floor(remainingSeconds / 60);
      var s = remainingSeconds % 60;
      timerEl.innerText = "Hold expires in " + (m < 10 ? '0' : '') + m + ":" + (s < 10 ? '0' : '') + s;
      remainingSeconds--;
    }
    setInterval(updateTimer, 1000);
    updateTimer();

    function notifyNative(type, payload) {
      try {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, payload || {})));
          return true;
        }
      } catch (e) {}
      return false;
    }

    function showStatus(text, bg, color) {
      statusBanner.style.display = 'block';
      statusBanner.style.background = bg;
      statusBanner.style.color = color;
      statusBanner.textContent = text;
    }

    function handlePaymentSuccess(bookingCode) {
      paymentInProgress = false;
      var code = bookingCode || CFG.bookingCode;
      var finalUrl = CFG.targetUrlWithSep + "status=success&code=" + encodeURIComponent(code);
      var contentEl = document.querySelector('.content');
      if (contentEl) {
        contentEl.innerHTML = '<div style="text-align: center; padding: 24px 10px;">' +
          '<div style="width: 72px; height: 72px; background: rgba(16, 185, 129, 0.2); border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 16px; border: 2px solid #10B981;">' +
            '<span style="font-size: 38px; color: #10B981;">✓</span>' +
          '</div>' +
          '<h2 style="color: #10B981; font-size: 22px; font-weight: 800; margin-bottom: 6px;">Payment Successful!</h2>' +
          '<p id="passCodeLabel" style="color: #FFFFFF; font-size: 16px; font-weight: 700; margin-bottom: 4px;"></p>' +
          '<p style="color: #9CA3AF; font-size: 14px; margin-bottom: 24px;">Your slot is locked in. Returning to TurfHub app...</p>' +
          '<a id="autoReturnAppBtn" href="#" class="btn" style="background: #10B981; color: #FFFFFF; font-size: 16px; font-weight: 800; padding: 16px; border-radius: 14px; text-decoration: none; box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4); display: block;">' +
            'Open Match Pass in App' +
          '</a>' +
        '</div>';
        var passLabel = document.getElementById('passCodeLabel');
        if (passLabel) passLabel.textContent = 'Pass Code: ' + code;
        var retBtn = document.getElementById('autoReturnAppBtn');
        if (retBtn) {
          retBtn.setAttribute('href', finalUrl);
          retBtn.addEventListener('click', function(e) {
            if (notifyNative('CHECKOUT_SUCCESS', { bookingId: CFG.bookingId, bookingCode: code })) {
              e.preventDefault();
            }
          });
        }
      }

      if (!notifyNative('CHECKOUT_SUCCESS', { bookingId: CFG.bookingId, bookingCode: code })) {
        try { window.location.replace(finalUrl); } catch (e) {}
      }
    }

    function cancelCheckoutAndReturn() {
      if (cancelBtn) { cancelBtn.disabled = true; cancelBtn.textContent = 'Releasing slot...'; }
      fetch('/v1/bookings/' + encodeURIComponent(CFG.bookingId) + '/payment/cancel-public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkoutToken: CFG.checkoutToken,
          reason: 'USER_CANCELLED_CHECKOUT'
        })
      })
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data && data.outcome === 'ALREADY_CONFIRMED') {
          handlePaymentSuccess(data.bookingCode);
          return;
        }
        if (!notifyNative('CHECKOUT_CANCELLED', { bookingId: CFG.bookingId })) {
          window.location.replace(CFG.targetUrlWithSep + 'status=cancelled');
        }
      })
      .catch(function() {
        if (!notifyNative('CHECKOUT_CANCELLED', { bookingId: CFG.bookingId })) {
          window.location.replace(CFG.targetUrlWithSep + 'status=cancelled');
        }
      });
    }

    function payWithRazorpay() {
      if (typeof Razorpay === 'undefined') {
        showStatus('Razorpay checkout script failed to load. Please check your connection and retry.', '#EF444422', '#EF4444');
        return;
      }

      if (!CFG.keyId || CFG.keyId === 'rzp_test_placeholder') {
        showStatus('Payment gateway configuration missing. Please return to the app.', '#EF444422', '#EF4444');
        return;
      }

      paymentInProgress = true;
      var options = {
        key: CFG.keyId,
        amount: CFG.totalPaise,
        currency: "INR",
        name: "TurfHub",
        description: CFG.groundDescription,
        order_id: CFG.gatewayOrderId,
        prefill: {
          name: CFG.customerName,
          contact: CFG.customerPhone,
          email: CFG.customerEmail
        },
        theme: { color: "#10B981" },
        modal: {
          ondismiss: function() {
            paymentInProgress = false;
            showStatus('Payment paused. Your slot hold is still active — retry anytime before expiry or click Cancel below.', '#374151', '#E5E7EB');
            notifyNative('CHECKOUT_DISMISSED', { bookingId: CFG.bookingId });
          }
        },
        handler: function(response) {
          paymentInProgress = false;
          showStatus('Verifying payment & confirming booking...', '#064E3B', '#6EE7B7');
          if (rzpBtn) rzpBtn.disabled = true;

          fetch('/v1/bookings/' + encodeURIComponent(CFG.bookingId) + '/payment/sync-public', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              checkoutToken: CFG.checkoutToken,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              razorpaySignature: response.razorpay_signature
            })
          })
          .then(function(res) { return res.json(); })
          .then(function(data) {
            if (data && (data.isConfirmed || data.status === 'CONFIRMED')) {
              handlePaymentSuccess(data.bookingCode);
            } else {
              showStatus('Payment verification in progress. Do not repay — returning to app...', '#F59E0B22', '#FBBF24');
              if (!notifyNative('CHECKOUT_VERIFYING', { bookingId: CFG.bookingId })) {
                setTimeout(function() {
                  window.location.replace(CFG.targetUrlWithSep + 'status=verifying');
                }, 1800);
              }
            }
          })
          .catch(function() {
            showStatus('Connection interrupted while confirming. If money was debited, your booking will auto-confirm shortly.', '#F59E0B22', '#FBBF24');
            notifyNative('CHECKOUT_VERIFYING', { bookingId: CFG.bookingId });
          });
        }
      };

      try {
        var rzpInstance = new Razorpay(options);
        rzpInstance.on('payment.failed', function(resp) {
          paymentInProgress = false;
          var desc = (resp && resp.error && resp.error.description) ? resp.error.description : 'Transaction unsuccessful';
          showStatus('Payment failed: ' + desc + '. Your hold is still active — you can try another method.', '#EF444422', '#EF4444');
          notifyNative('CHECKOUT_FAILED', { bookingId: CFG.bookingId, description: desc });
        });
        rzpInstance.open();
      } catch (e) {
        paymentInProgress = false;
        showStatus('Error launching Razorpay: ' + e.message, '#EF444422', '#EF4444');
        notifyNative('CHECKOUT_FAILED', { bookingId: CFG.bookingId, description: e.message });
      }
    }

    window.addEventListener('DOMContentLoaded', function() {
      notifyNative('CHECKOUT_READY', { bookingId: CFG.bookingId });
      if (CFG.keyId && CFG.keyId !== 'rzp_test_placeholder') {
        setTimeout(payWithRazorpay, 600);
      }
    });
  </script>
</body>
</html>`;
  }

  private renderHtmlMessage(
    title: string,
    safeHtmlBody: string,
    accentColor: string,
    actionUrl?: string,
    actionLabel?: string,
  ): string {
    const safeTitle = this.escapeHtml(title);
    const safeAction = actionUrl ? this.sanitizeRedirectUrl(actionUrl, 'unknown') : undefined;
    const safeLabel = this.escapeHtml(actionLabel || 'Open App');
    const safeActionLiteral = safeAction
      ? JSON.stringify(safeAction).replace(/</g, '\\u003c')
      : 'null';
    const nativeEventType = safeAction?.includes('status=success')
      ? 'CHECKOUT_SUCCESS'
      : safeAction?.includes('status=cancelled')
        ? 'CHECKOUT_CANCELLED'
        : safeAction?.includes('status=expired')
          ? 'CHECKOUT_EXPIRED'
          : 'CHECKOUT_CLOSE';
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} - TurfHub</title>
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
    .title { font-size: 24px; font-weight: 800; color: ${this.escapeHtml(accentColor)}; margin-bottom: 12px; }
    .msg { font-size: 15px; color: #9CA3AF; line-height: 1.5; margin-bottom: 24px; }
    .btn {
      display: inline-block;
      background: ${this.escapeHtml(accentColor)};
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
    <div class="title">${safeTitle}</div>
    <div class="msg">${safeHtmlBody}</div>
    ${safeAction ? `<a id="msgActionBtn" href="${this.escapeHtml(safeAction)}" class="btn">${safeLabel}</a>` : ''}
  </div>
  <script>
    (function() {
      var targetUrl = ${safeActionLiteral};
      var eventType = ${JSON.stringify(nativeEventType)};
      function notifyClose() {
        try {
          if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: eventType }));
            return true;
          }
        } catch (e) {}
        return false;
      }
      var btn = document.getElementById('msgActionBtn');
      if (btn) {
        btn.addEventListener('click', function(e) {
          if (notifyClose()) e.preventDefault();
        });
      }
      if (!notifyClose() && targetUrl) {
        setTimeout(function() { window.location.href = targetUrl; }, 2000);
      } else if (window.ReactNativeWebView) {
        setTimeout(notifyClose, 1200);
      }
    })();
  </script>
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
