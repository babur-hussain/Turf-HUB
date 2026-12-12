import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientSession, Connection, Types } from 'mongoose';
import { InjectConnection } from '@nestjs/mongoose';
import { addDays } from 'date-fns';
import {
  GroundSlotDurationMinutes,
  GroundStatus,
  SportType,
  BlockRecurrenceType,
} from '@turfhub/shared';
import { GroundRepository } from '../repositories/ground.repository';
import { VenueRepository } from '../repositories/venue.repository';
import { VenueBlockRepository } from '../repositories/venue-block.repository';
import { SlotRepository } from '../../availability/repositories/slot.repository';
import { BookingRepository } from '../../bookings/repositories/booking.repository';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { timeWindowsOverlap } from '../../pricing/repositories/pricing-rule.repository';
import { withTransaction } from '../../../database/database.module';

export interface OperatingHourDto {
  dayOfWeek: number; // 0 = Sun, 6 = Sat
  open: string; // "HH:mm"
  close: string; // "HH:mm"
}

export function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function resolveAlignedBaseDuration(
  requestedBase: number,
  sessions?: number[],
  autoAlignBaseGrid?: boolean,
): number {
  if (!autoAlignBaseGrid || !sessions || sessions.length === 0) {
    return requestedBase;
  }
  let candidate = requestedBase;
  for (const s of sessions) {
    candidate = gcdInt(candidate, s);
  }
  return candidate >= 15 ? candidate : requestedBase;
}

export function validateOperatingHours(
  hours: OperatingHourDto[],
  slotDurationMinutes: number,
  allowTrailingRemainder = false,
): void {
  // 1. Check window divisibility
  if (!allowTrailingRemainder) {
    for (const w of hours) {
      const [openH, openM] = w.open.split(':').map(Number);
      const [closeH, closeM] = w.close.split(':').map(Number);

      const openMin = (openH || 0) * 60 + (openM || 0);
      const closeMin = (closeH || 0) * 60 + (closeM || 0);

      let duration = closeMin - openMin;
      if (closeMin <= openMin) {
        duration = closeMin + 24 * 60 - openMin; // Overnight
      }

      if (duration % slotDurationMinutes !== 0) {
        throw new BadRequestException({
          code: 'OPERATING_HOURS_NOT_DIVISIBLE',
          message: `Operating window ${w.open} - ${w.close} (${duration} minutes) on day ${w.dayOfWeek} is not divisible by slot duration ${slotDurationMinutes} minutes.`,
        });
      }
    }
  }

  // 2. Check for overlaps within the same day of week
  for (let day = 0; day <= 6; day++) {
    const dayWindows = hours.filter(h => h.dayOfWeek === day);
    for (let i = 0; i < dayWindows.length; i++) {
      for (let j = i + 1; j < dayWindows.length; j++) {
        const w1 = dayWindows[i]!;
        const w2 = dayWindows[j]!;
        if (timeWindowsOverlap(w1.open, w1.close, w2.open, w2.close)) {
          throw new BadRequestException({
            code: 'OPERATING_HOURS_OVERLAP',
            message: `Operating windows ${w1.open}-${w1.close} and ${w2.open}-${w2.close} overlap on day ${day}.`,
          });
        }
      }
    }
  }
}

export interface SessionPackageDiscountInput {
  durationMinutes: number;
  label?: string;
  discountBps?: number;
  fixedTotalPaise?: number;
  active?: boolean;
}

export function validateSessionDurations(
  slotDurationMinutes: number,
  allowedSessionDurations?: number[],
  sessionPackageDiscounts?: SessionPackageDiscountInput[],
): void {
  if (allowedSessionDurations && allowedSessionDurations.length > 0) {
    for (const dur of allowedSessionDurations) {
      if (dur < slotDurationMinutes || dur % slotDurationMinutes !== 0) {
        throw new BadRequestException({
          code: 'SESSION_DURATION_NOT_DIVISIBLE',
          message: `Session duration ${dur} minutes must be a multiple of base slot duration ${slotDurationMinutes} minutes (switch base slot duration to 30 minutes to mix 60/90/120/180 min sessions).`,
        });
      }
    }
  }
  if (sessionPackageDiscounts && sessionPackageDiscounts.length > 0) {
    for (const pkg of sessionPackageDiscounts) {
      if (
        pkg.durationMinutes < slotDurationMinutes ||
        pkg.durationMinutes % slotDurationMinutes !== 0
      ) {
        throw new BadRequestException({
          code: 'PACKAGE_DURATION_NOT_DIVISIBLE',
          message: `Package duration ${pkg.durationMinutes} minutes must be a multiple of base slot duration ${slotDurationMinutes} minutes.`,
        });
      }
    }
  }
}

export interface CreateGroundDto {
  name: string;
  sport: SportType;
  sizeLabel: string;
  surface: string;
  capacity?: number;
  slotDurationMinutes: GroundSlotDurationMinutes;
  allowedSessionDurations?: number[];
  sessionPackageDiscounts?: SessionPackageDiscountInput[];
  operatingHours: OperatingHourDto[];
  minBookingSlots?: number;
  maxBookingSlots?: number;
  advanceBookingDays?: number;
  bufferMinutes?: number;
  bookingCutoffMinutes?: number;
  status?: GroundStatus;
}

export interface UpdateGroundDto {
  name?: string;
  sport?: SportType;
  sizeLabel?: string;
  surface?: string;
  capacity?: number;
  slotDurationMinutes?: GroundSlotDurationMinutes;
  autoAlignBaseGrid?: boolean;
  allowedSessionDurations?: number[];
  sessionPackageDiscounts?: SessionPackageDiscountInput[];
  operatingHours?: OperatingHourDto[];
  minBookingSlots?: number;
  maxBookingSlots?: number;
  advanceBookingDays?: number;
  bufferMinutes?: number;
  bookingCutoffMinutes?: number;
  status?: GroundStatus;
}

export interface BlockSlotsDto {
  from: string; // ISO string
  to: string; // ISO string
  reason: string;
  recurrence?: {
    type: BlockRecurrenceType;
    until?: string;
  };
}

@Injectable()
export class OwnerGroundService {
  private readonly slotWindowDays: number;

  constructor(
    private readonly groundRepo: GroundRepository,
    private readonly venueRepo: VenueRepository,
    private readonly venueBlockRepo: VenueBlockRepository,
    private readonly slotRepo: SlotRepository,
    private readonly bookingRepo: BookingRepository,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {
    this.slotWindowDays = Number(this.configService.get('SLOT_WINDOW_DAYS')) || 60;
  }

  async getGrounds(venueId: string) {
    return this.groundRepo.findByVenue(venueId);
  }

  async getGroundById(groundId: string) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground || ground.deletedAt) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }
    return ground;
  }

  async createGround(
    venueId: string,
    dto: CreateGroundDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    validateOperatingHours(dto.operatingHours, dto.slotDurationMinutes);
    validateSessionDurations(
      dto.slotDurationMinutes,
      dto.allowedSessionDurations,
      dto.sessionPackageDiscounts,
    );

    const normalizedSessions = dto.allowedSessionDurations?.length
      ? Array.from(new Set(dto.allowedSessionDurations)).sort((a, b) => a - b)
      : [dto.slotDurationMinutes];
    const maxRequiredSlots = Math.max(
      dto.maxBookingSlots ?? 6,
      ...normalizedSessions.map(d => Math.ceil(d / dto.slotDurationMinutes)),
    );

    const ground = await this.groundRepo.create({
      tenantId: venue.tenantId,
      venueId: new Types.ObjectId(venueId),
      name: dto.name,
      sport: dto.sport,
      sizeLabel: dto.sizeLabel,
      surface: dto.surface,
      capacity: dto.capacity ?? 10,
      slotDurationMinutes: dto.slotDurationMinutes,
      allowedSessionDurations: normalizedSessions,
      sessionPackageDiscounts: (dto.sessionPackageDiscounts || []).map(p => ({
        ...p,
        active: p.active ?? true,
      })),
      operatingHours: dto.operatingHours,
      minBookingSlots: dto.minBookingSlots ?? 1,
      maxBookingSlots: maxRequiredSlots,
      advanceBookingDays: dto.advanceBookingDays ?? 14,
      bufferMinutes: dto.bufferMinutes ?? 0,
      bookingCutoffMinutes: dto.bookingCutoffMinutes ?? 30,
      status: dto.status ?? GroundStatus.ACTIVE,
      deletedAt: null,
    } as any);

    // If ACTIVE, generate rolling slot window
    if (ground.status === GroundStatus.ACTIVE) {
      const windowDays = Math.min(ground.advanceBookingDays || 14, this.slotWindowDays);
      const now = new Date();
      await this.slotRepo.generateSlots(ground.id, now, addDays(now, windowDays));
    }

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'GROUND_CREATED',
      entity: 'Ground',
      entityId: ground.id,
      after: { name: ground.name, venueId, sport: ground.sport },
      ip,
      userAgent,
    });

    return ground;
  }

  async updateGround(
    groundId: string,
    dto: UpdateGroundDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.getGroundById(groundId);

    const newSessions = dto.allowedSessionDurations ?? ground.allowedSessionDurations;
    const requestedDuration = dto.slotDurationMinutes ?? ground.slotDurationMinutes;
    const newDuration = resolveAlignedBaseDuration(
      requestedDuration,
      newSessions,
      dto.autoAlignBaseGrid,
    );
    const newHours = dto.operatingHours ?? ground.operatingHours;
    const newPackages = dto.sessionPackageDiscounts ?? ground.sessionPackageDiscounts;

    validateSessionDurations(newDuration, newSessions, newPackages as any);

    const updatePayload: Record<string, any> = { ...dto };
    delete updatePayload.autoAlignBaseGrid;
    if (newDuration !== ground.slotDurationMinutes || dto.slotDurationMinutes !== undefined) {
      updatePayload.slotDurationMinutes = newDuration;
    }
    if (dto.allowedSessionDurations) {
      updatePayload.allowedSessionDurations = Array.from(new Set(dto.allowedSessionDurations)).sort(
        (a, b) => a - b,
      );
    }
    if (dto.sessionPackageDiscounts) {
      updatePayload.sessionPackageDiscounts = dto.sessionPackageDiscounts.map(p => ({
        ...p,
        active: p.active ?? true,
      }));
    }
    if (newSessions && newSessions.length > 0) {
      const neededMaxSlots = Math.max(...newSessions.map(d => Math.ceil(d / newDuration)));
      const requestedMax = dto.maxBookingSlots ?? ground.maxBookingSlots ?? 6;
      if (neededMaxSlots > requestedMax) {
        updatePayload.maxBookingSlots = neededMaxSlots;
      }
    }

    const isScheduleChanging =
      newDuration !== ground.slotDurationMinutes || dto.operatingHours !== undefined;

    if (isScheduleChanging) {
      validateOperatingHours(newHours as any, newDuration);

      // Check if any future HELD or BOOKED slots exist
      const conflictingSlots = await this.slotRepo.findFutureConflictingSlots(groundId, new Date());

      if (conflictingSlots.length > 0) {
        throw new ConflictException({
          code: 'FUTURE_SLOT_CHANGE_CONFLICT',
          message: `Cannot change operating hours or slot duration. ${conflictingSlots.length} future slot(s) are already booked or held.`,
          conflicts: conflictingSlots.map(s => ({
            slotId: s.id,
            startTime: s.startTime,
            endTime: s.endTime,
            status: s.status,
            bookingId: s.bookingId,
          })),
        });
      }

      // Safe to regenerate future AVAILABLE slots
      return withTransaction(this.connection, async (session: ClientSession) => {
        const updated = await this.groundRepo.findByIdAndUpdate(
          groundId,
          { $set: updatePayload },
          { session },
        );

        const now = new Date();
        await this.slotRepo.deleteFutureAvailableSlots(groundId, now, session);

        const windowDays = Math.min(
          dto.advanceBookingDays ?? ground.advanceBookingDays ?? 14,
          this.slotWindowDays,
        );
        await this.slotRepo.generateSlots(groundId, now, addDays(now, windowDays), session);

        await this.auditLog.record({
          actorId: userId,
          tenantId: ground.tenantId.toString(),
          action: 'GROUND_UPDATED',
          entity: 'Ground',
          entityId: ground.id,
          before: { name: ground.name, slotDurationMinutes: ground.slotDurationMinutes },
          after: dto,
          ip,
          userAgent,
        });

        return updated;
      });
    }

    const updated = await this.groundRepo.findByIdAndUpdate(groundId, { $set: updatePayload });

    await this.auditLog.record({
      actorId: userId,
      tenantId: ground.tenantId.toString(),
      action: 'GROUND_UPDATED',
      entity: 'Ground',
      entityId: ground.id,
      before: { name: ground.name },
      after: dto,
      ip,
      userAgent,
    });

    return updated;
  }

  async updateGroundStatus(
    groundId: string,
    status: GroundStatus,
    force = false,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.getGroundById(groundId);

    if (status === GroundStatus.INACTIVE || status === GroundStatus.MAINTENANCE) {
      const upcoming = await this.bookingRepo.findUpcomingBookingsForGround(groundId);
      if (upcoming.length > 0 && !force) {
        throw new ConflictException({
          code: 'UPCOMING_BOOKINGS_EXIST',
          message: `Cannot deactivate ground. ${upcoming.length} upcoming booking(s) exist. Use ?force=true to override.`,
          bookings: upcoming.map(b => ({
            bookingId: b.id,
            bookingCode: b.bookingCode,
            startTime: b.startTime,
            endTime: b.endTime,
          })),
        });
      }

      // Block future available slots
      const now = new Date();
      await this.slotRepo.blockSlots(
        groundId,
        now,
        addDays(now, this.slotWindowDays),
        new Types.ObjectId(),
        `Ground marked ${status}`,
      );
    } else if (status === GroundStatus.ACTIVE) {
      // Generate slots for rolling window
      const now = new Date();
      const windowDays = Math.min(ground.advanceBookingDays || 14, this.slotWindowDays);
      await this.slotRepo.generateSlots(groundId, now, addDays(now, windowDays));
    }

    const updated = await this.groundRepo.updateStatus(groundId, status);

    await this.auditLog.record({
      actorId: userId,
      tenantId: ground.tenantId.toString(),
      action: 'GROUND_STATUS_CHANGED',
      entity: 'Ground',
      entityId: ground.id,
      before: { status: ground.status },
      after: { status },
      ip,
      userAgent,
    });

    return updated;
  }

  async blockGroundSlots(
    groundId: string,
    dto: BlockSlotsDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.getGroundById(groundId);
    const tenantId = ground.tenantId;

    const fromDate = new Date(dto.from);
    const toDate = new Date(dto.to);

    return withTransaction(this.connection, async (session: ClientSession) => {
      const block = await this.venueBlockRepo.create(
        {
          tenantId,
          venueId: ground.venueId,
          groundId: ground._id,
          from: fromDate,
          to: toDate,
          reason: dto.reason,
          recurrence: dto.recurrence || { type: BlockRecurrenceType.NONE },
        } as any,
        { session },
      );

      // Block initial instance
      await this.slotRepo.blockSlots(groundId, fromDate, toDate, block._id, dto.reason, session);

      // Handle weekly recurrence
      if (dto.recurrence?.type === BlockRecurrenceType.WEEKLY && dto.recurrence.until) {
        const untilDate = new Date(dto.recurrence.until);
        let nextFrom = addDays(fromDate, 7);
        let nextTo = addDays(toDate, 7);

        while (nextFrom <= untilDate) {
          await this.slotRepo.blockSlots(
            groundId,
            nextFrom,
            nextTo,
            block._id,
            dto.reason,
            session,
          );
          nextFrom = addDays(nextFrom, 7);
          nextTo = addDays(nextTo, 7);
        }
      }

      await this.auditLog.record({
        actorId: userId,
        tenantId: tenantId.toString(),
        action: 'SLOTS_BLOCKED',
        entity: 'VenueBlock',
        entityId: block.id,
        after: { groundId, from: dto.from, to: dto.to, reason: dto.reason },
        ip,
        userAgent,
      });

      return block;
    });
  }

  async unblockGroundSlots(
    groundId: string,
    blockId: string,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.getGroundById(groundId);
    const block = await this.venueBlockRepo.findById(blockId);
    if (!block) {
      throw new NotFoundException({ code: 'BLOCK_NOT_FOUND', message: 'Block record not found' });
    }

    return withTransaction(this.connection, async (session: ClientSession) => {
      await this.slotRepo.unblockSlots(groundId, blockId, session);
      await this.venueBlockRepo.deleteById(blockId, { session });

      await this.auditLog.record({
        actorId: userId,
        tenantId: ground.tenantId.toString(),
        action: 'SLOTS_UNBLOCKED',
        entity: 'VenueBlock',
        entityId: blockId,
        ip,
        userAgent,
      });

      return { success: true, message: 'Slots unblocked successfully' };
    });
  }
}
