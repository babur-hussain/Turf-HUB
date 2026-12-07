import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Model, Types } from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import { SlotStatus, VenueStatus, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { Slot, SlotDocument } from '../schemas/slot.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { SlotWaitlistRepository } from '../repositories/slot-waitlist.repository';

export interface SlotsReleasedEvent {
  slotIds: string[];
}

export interface WaitlistSlotReleasedEvent {
  userId: string;
  tenantId: string;
  venueId: string;
  groundId: string;
  slotId: string;
  venueName: string;
  groundName: string;
  date: string;
  time: string;
}

@Injectable()
export class SlotWaitlistService {
  private readonly logger = new Logger(SlotWaitlistService.name);

  constructor(
    private readonly waitlistRepo: SlotWaitlistRepository,
    @InjectModel(Slot.name) private readonly slotModel: Model<SlotDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Subscribes authenticated player to release alerts for a HELD or BOOKED future slot.
   */
  async joinWaitlist(userId: string, venueId: string, slotId: string) {
    if (!Types.ObjectId.isValid(venueId) || !Types.ObjectId.isValid(slotId)) {
      throw new BadRequestException({
        code: 'INVALID_SLOT_OR_VENUE_ID',
        message: 'Invalid venue or slot ID',
      });
    }

    const slot = await this.slotModel
      .findById(new Types.ObjectId(slotId), null, { bypassTenantGuard: true } as any)
      .lean()
      .exec();

    if (!slot || slot.venueId.toString() !== venueId) {
      throw new NotFoundException({
        code: 'SLOT_NOT_FOUND',
        message: 'Slot not found for this venue',
      });
    }

    const now = new Date();
    if (new Date(slot.startTime) <= now) {
      throw new BadRequestException({
        code: 'SLOT_IN_PAST',
        message: 'Cannot join waitlist for a past slot',
      });
    }

    if (slot.status === SlotStatus.BLOCKED) {
      throw new BadRequestException({
        code: 'SLOT_BLOCKED',
        message: 'This slot has been closed by the venue owner',
      });
    }

    const holdExpired =
      slot.status === SlotStatus.HELD && slot.heldUntil && new Date(slot.heldUntil) <= now;

    if (slot.status === SlotStatus.AVAILABLE || holdExpired) {
      return {
        joined: false,
        alreadyAvailable: true,
        slotId,
        status: 'AVAILABLE',
        message: 'This slot is currently available to book right now.',
      };
    }

    if (
      slot.status === SlotStatus.HELD &&
      slot.heldByUserId &&
      slot.heldByUserId.toString() === userId
    ) {
      throw new BadRequestException({
        code: 'ALREADY_HELD_BY_YOU',
        message: 'You currently hold this slot.',
      });
    }

    const entry = await this.waitlistRepo.upsertWaitingEntry({
      tenantId: slot.tenantId,
      venueId: slot.venueId,
      groundId: slot.groundId,
      slotId: slot._id,
      userId,
      slotStartTime: new Date(slot.startTime),
      slotEndTime: new Date(slot.endTime),
    });

    return {
      joined: true,
      alreadyAvailable: false,
      slotId: entry.slotId.toString(),
      status: entry.status,
    };
  }

  /**
   * Cancels player's waitlist subscription for a slot.
   */
  async leaveWaitlist(userId: string, venueId: string, slotId: string) {
    if (!Types.ObjectId.isValid(venueId) || !Types.ObjectId.isValid(slotId)) {
      throw new BadRequestException({
        code: 'INVALID_SLOT_OR_VENUE_ID',
        message: 'Invalid venue or slot ID',
      });
    }

    const slot = await this.slotModel
      .findById(new Types.ObjectId(slotId), { _id: 1, tenantId: 1, venueId: 1 }, {
        bypassTenantGuard: true,
      } as any)
      .lean()
      .exec();

    if (!slot || slot.venueId.toString() !== venueId) {
      throw new NotFoundException({
        code: 'SLOT_NOT_FOUND',
        message: 'Slot not found for this venue',
      });
    }

    await this.waitlistRepo.cancelWaitingEntry(slot.tenantId, slotId, userId);
    return {
      joined: false,
      slotId,
      status: 'CANCELLED',
    };
  }

  /**
   * Returns all slot IDs at a venue currently waitlisted by the authenticated player.
   */
  async getMyWaitlistForVenue(userId: string, venueId: string) {
    if (!Types.ObjectId.isValid(venueId)) {
      throw new BadRequestException({
        code: 'INVALID_VENUE_ID',
        message: 'Invalid venue ID',
      });
    }

    const slotIds = await this.waitlistRepo.findActiveSlotIdsForUserAtVenue(userId, venueId);
    return { venueId, slotIds };
  }

  /**
   * Notifies waiting players when slots transition back to AVAILABLE (booking cancel or hold expiry).
   */
  @OnEvent('slots.released')
  async handleSlotsReleased(payload: SlotsReleasedEvent) {
    if (!payload?.slotIds || payload.slotIds.length === 0) return;

    try {
      const entries = await this.waitlistRepo.claimWaitingEntriesForSlots(payload.slotIds);
      if (entries.length === 0) return;

      const venueIds = Array.from(new Set(entries.map(e => e.venueId.toString()))).map(
        id => new Types.ObjectId(id),
      );
      const groundIds = Array.from(new Set(entries.map(e => e.groundId.toString()))).map(
        id => new Types.ObjectId(id),
      );

      const [venues, grounds] = await Promise.all([
        this.venueModel
          .find(
            { _id: { $in: venueIds }, status: VenueStatus.LIVE, deletedAt: null },
            { _id: 1, name: 1, timezone: 1 },
            { bypassTenantGuard: true } as any,
          )
          .lean()
          .exec(),
        this.groundModel
          .find({ _id: { $in: groundIds } }, { _id: 1, name: 1 }, {
            bypassTenantGuard: true,
          } as any)
          .lean()
          .exec(),
      ]);

      const venueMap = new Map(venues.map(v => [v._id.toString(), v]));
      const groundMap = new Map(grounds.map(g => [g._id.toString(), g]));

      for (const entry of entries) {
        const venue = venueMap.get(entry.venueId.toString());
        if (!venue) continue;

        const tz = venue.timezone || DEFAULT_TIMEZONE;
        const zoned = toZonedTime(new Date(entry.slotStartTime), tz);
        const dateStr = format(zoned, 'yyyy-MM-dd');
        const timeStr = format(zoned, 'h:mm a');
        const groundName = groundMap.get(entry.groundId.toString())?.name || 'Turf Pitch';

        this.eventEmitter.emit('waitlist.slot_released', {
          userId: entry.userId.toString(),
          tenantId: entry.tenantId.toString(),
          venueId: entry.venueId.toString(),
          groundId: entry.groundId.toString(),
          slotId: entry.slotId.toString(),
          venueName: venue.name || 'TurfHub Arena',
          groundName,
          date: dateStr,
          time: timeStr,
        } satisfies WaitlistSlotReleasedEvent);
      }
    } catch (err: any) {
      this.logger.error(`Failed processing waitlist alerts on slots.released: ${err?.message}`);
    }
  }
}
