import { Injectable, ConflictException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ClientSession, Model, Types } from 'mongoose';
import { addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SlotStatus, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { Slot, SlotDocument } from '../schemas/slot.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { AvailabilityStreamService } from '../services/availability-stream.service';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { withTransaction } from '../../../database/database.module';

export class SlotUnavailableError extends Error {
  constructor(message = 'One or more requested slots are not available for booking.') {
    super(message);
    this.name = 'SlotUnavailableError';
  }
}

@Injectable()
export class SlotRepository extends TenantScopedRepository<SlotDocument> {
  constructor(
    @InjectModel(Slot.name) slotModel: Model<SlotDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @Optional() private readonly streamService?: AvailabilityStreamService,
    @Optional() private readonly eventEmitter?: EventEmitter2,
  ) {
    super(slotModel);
  }

  /**
   * Generates bookable discrete slots between fromDate and toDate based on operating hours.
   * Supports:
   * - Overnight hours (e.g. 18:00-02:00 next day)
   * - Multiple windows per day
   * - Venue closedDates auto-blocking
   * - Idempotent insertion via unique compound index
   */
  async generateSlots(
    groundId: string | Types.ObjectId,
    fromDate: Date,
    toDate: Date,
    session?: ClientSession,
    explicitTenantId?: Types.ObjectId,
  ): Promise<{ generatedCount: number }> {
    const groundOid = new Types.ObjectId(groundId);
    const tenantId = explicitTenantId || this.getTenantId();
    const queryOpts: Record<string, any> = {
      ...(session ? { session } : {}),
      ...(explicitTenantId ? { bypassTenantGuard: true } : {}),
    };
    const ground = await this.groundModel
      .findOne(
        {
          _id: groundOid,
          tenantId,
        },
        null,
        Object.keys(queryOpts).length ? queryOpts : undefined,
      )
      .exec();

    if (!ground) {
      throw new Error(`Ground not found: ${groundId}`);
    }

    const venue = await this.venueModel
      .findOne(
        {
          _id: ground.venueId,
          tenantId,
        },
        null,
        Object.keys(queryOpts).length ? queryOpts : undefined,
      )
      .exec();

    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const durationMinutes = ground.slotDurationMinutes || 60;
    const bufferMinutes = ground.bufferMinutes || 0;
    const totalSlotMinutes = durationMinutes + bufferMinutes;

    const closedDateStrings = new Set(
      (venue?.closedDates || []).map(d =>
        format(toZonedTime(d, timezone), 'yyyy-MM-dd', { timeZone: timezone }),
      ),
    );

    const slotsToInsert: Partial<Slot>[] = [];

    // Iterate through calendar days in venue timezone
    const currentDay = new Date(fromDate);
    while (currentDay <= toDate) {
      const zonedDay = toZonedTime(currentDay, timezone);
      const dayOfWeek = zonedDay.getDay(); // 0 = Sunday, 6 = Saturday
      const dateStr = format(zonedDay, 'yyyy-MM-dd', { timeZone: timezone });
      const nextDateStr = format(addDays(zonedDay, 1), 'yyyy-MM-dd', { timeZone: timezone });

      const isVenueClosed = closedDateStrings.has(dateStr);

      // Support multiple operating windows per day
      const windows = ground.operatingHours.filter(h => h.dayOfWeek === dayOfWeek);

      for (const opHour of windows) {
        const [openHour, openMin] = opHour.open.split(':').map(Number);
        const [closeHour, closeMin] = opHour.close.split(':').map(Number);

        const openMinute = (openHour || 0) * 60 + (openMin || 0);
        let endMinute = (closeHour || 0) * 60 + (closeMin || 0);

        // Overnight window detection: close <= open means the window extends into the next calendar day
        if (endMinute <= openMinute) {
          endMinute += 24 * 60; // Add 1440 minutes for next day
        }

        let currentMinute = openMinute;
        while (currentMinute + durationMinutes <= endMinute) {
          const slotStartMinute = currentMinute;
          const slotEndMinute = currentMinute + durationMinutes;

          // Determine start date string and local HH:mm
          const startTargetDate = slotStartMinute >= 1440 ? nextDateStr : dateStr;
          const startMinuteOfDay =
            slotStartMinute >= 1440 ? slotStartMinute - 1440 : slotStartMinute;
          const startH = Math.floor(startMinuteOfDay / 60);
          const startM = startMinuteOfDay % 60;

          // Determine end date string and local HH:mm
          const endTargetDate = slotEndMinute >= 1440 ? nextDateStr : dateStr;
          const endMinuteOfDay = slotEndMinute >= 1440 ? slotEndMinute - 1440 : slotEndMinute;
          const endH = Math.floor(endMinuteOfDay / 60);
          const endM = endMinuteOfDay % 60;

          const startStr = `${startTargetDate} ${String(startH).padStart(2, '0')}:${String(startM).padStart(2, '0')}:00`;
          const endStr = `${endTargetDate} ${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}:00`;

          const utcStart = fromZonedTime(startStr, timezone);
          const utcEnd = fromZonedTime(endStr, timezone);

          slotsToInsert.push({
            tenantId,
            venueId: ground.venueId,
            groundId: ground._id as Types.ObjectId,
            startTime: utcStart,
            endTime: utcEnd,
            status: isVenueClosed ? SlotStatus.BLOCKED : SlotStatus.AVAILABLE,
            blockReason: isVenueClosed ? 'Venue Closed' : undefined,
          });

          currentMinute += totalSlotMinutes;
        }
      }

      currentDay.setDate(currentDay.getDate() + 1);
    }

    if (slotsToInsert.length === 0) {
      return { generatedCount: 0 };
    }

    let insertedCount = 0;
    try {
      const inserted = await this.model.insertMany(slotsToInsert, {
        ordered: false,
        session,
      });
      insertedCount = inserted.length;
    } catch (err: any) {
      // E11000 duplicate key error is expected when slots already exist
      if (err?.code === 11000 || err?.name === 'MongoBulkWriteError') {
        insertedCount = err?.result?.nInserted || 0;
      } else {
        throw err;
      }
    }

    return { generatedCount: insertedCount };
  }

  /**
   * Blocks available slots within a range.
   * If any slot is BOOKED or HELD, fails atomically and lists the conflicts.
   */
  async blockSlots(
    groundId: string | Types.ObjectId,
    fromDate: Date,
    toDate: Date,
    blockId: Types.ObjectId,
    reason: string,
    session?: ClientSession,
  ): Promise<{ blockedCount: number }> {
    const groundOid = new Types.ObjectId(groundId);
    const tenantId = this.getTenantId();

    // 1. Check for conflicting HELD or BOOKED slots
    const conflicts = await this.model
      .find(
        {
          groundId: groundOid,
          tenantId,
          startTime: { $lt: toDate },
          endTime: { $gt: fromDate },
          status: { $in: [SlotStatus.BOOKED, SlotStatus.HELD] },
        },
        null,
        { session },
      )
      .exec();

    if (conflicts.length > 0) {
      throw new ConflictException({
        code: 'SLOT_BLOCK_CONFLICT',
        message: `Cannot block slots. ${conflicts.length} conflicting booking(s) or hold(s) exist in this window.`,
        conflicts: conflicts.map(c => ({
          slotId: c._id,
          startTime: c.startTime,
          endTime: c.endTime,
          status: c.status,
          bookingId: c.bookingId,
        })),
      });
    }

    // 2. Find matching available slot IDs for stream notification
    const slotsToBlock = await this.model
      .find(
        {
          groundId: groundOid,
          tenantId,
          startTime: { $lt: toDate },
          endTime: { $gt: fromDate },
          status: SlotStatus.AVAILABLE,
        },
        { _id: 1 },
        { session },
      )
      .lean()
      .exec();
    const slotOids = slotsToBlock.map(s => s._id as Types.ObjectId);

    // 3. Mark AVAILABLE slots as BLOCKED
    const res = await this.model.updateMany(
      {
        groundId: groundOid,
        tenantId,
        startTime: { $lt: toDate },
        endTime: { $gt: fromDate },
        status: SlotStatus.AVAILABLE,
      },
      {
        $set: {
          status: SlotStatus.BLOCKED,
          blockId,
          blockReason: reason,
        },
      },
      { session },
    );

    await this.notifyStream(slotOids, 'UNAVAILABLE');

    return { blockedCount: res.modifiedCount };
  }

  /**
   * Unblocks only slots associated with a specific blockId.
   */
  async unblockSlots(
    groundId: string | Types.ObjectId,
    blockId: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<{ unblockedCount: number }> {
    const groundOid = new Types.ObjectId(groundId);
    const blockOid = new Types.ObjectId(blockId);
    const tenantId = this.getTenantId();

    const slotsToUnblock = await this.model
      .find(
        {
          groundId: groundOid,
          tenantId,
          blockId: blockOid,
          status: SlotStatus.BLOCKED,
        },
        { _id: 1 },
        { session },
      )
      .lean()
      .exec();
    const slotOids = slotsToUnblock.map(s => s._id as Types.ObjectId);

    const res = await this.model.updateMany(
      {
        groundId: groundOid,
        tenantId,
        blockId: blockOid,
        status: SlotStatus.BLOCKED,
      },
      {
        $set: {
          status: SlotStatus.AVAILABLE,
        },
        $unset: {
          blockId: 1,
          blockReason: 1,
        },
      },
      { session },
    );

    await this.notifyStream(slotOids, 'AVAILABLE');

    return { unblockedCount: res.modifiedCount };
  }

  /**
   * Deletes future AVAILABLE slots when ground operating hours change.
   */
  async deleteFutureAvailableSlots(
    groundId: string | Types.ObjectId,
    fromDate: Date,
    session?: ClientSession,
    explicitTenantId?: Types.ObjectId,
  ): Promise<{ deletedCount: number }> {
    const groundOid = new Types.ObjectId(groundId);
    const tenantId = explicitTenantId || this.getTenantId();

    const res = await this.model.deleteMany(
      {
        groundId: groundOid,
        tenantId,
        startTime: { $gte: fromDate },
        status: SlotStatus.AVAILABLE,
      },
      {
        ...(session ? { session } : {}),
        ...(explicitTenantId ? { bypassTenantGuard: true } : {}),
      } as any,
    );

    return { deletedCount: res.deletedCount || 0 };
  }

  /**
   * Checks if any future slots are BOOKED or HELD.
   */
  async findFutureConflictingSlots(
    groundId: string | Types.ObjectId,
    fromDate: Date,
    explicitTenantId?: Types.ObjectId,
  ): Promise<SlotDocument[]> {
    const groundOid = new Types.ObjectId(groundId);
    const tenantId = explicitTenantId || this.getTenantId();

    return this.model
      .find(
        {
          groundId: groundOid,
          tenantId,
          startTime: { $gte: fromDate },
          status: { $in: [SlotStatus.BOOKED, SlotStatus.HELD] },
        },
        null,
        explicitTenantId ? { bypassTenantGuard: true } : undefined,
      )
      .exec();
  }

  /**
   * Holds a set of slots for a user inside an atomic MongoDB transaction.
   */
  async holdSlots(
    slotIds: (string | Types.ObjectId)[],
    userId: string | Types.ObjectId,
    holdSeconds = 600,
    tenantIdOverride?: string | Types.ObjectId,
    existingSession?: ClientSession,
  ): Promise<{ success: boolean; heldCount: number; heldUntil: Date }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const userOid = new Types.ObjectId(userId);
    const now = new Date();
    const heldUntil = new Date(now.getTime() + holdSeconds * 1000);
    const tenantId = tenantIdOverride ? new Types.ObjectId(tenantIdOverride) : this.getTenantId();

    const executeHold = async (session: ClientSession) => {
      const updateResult = await this.model.updateMany(
        {
          _id: { $in: oids },
          tenantId,
          $or: [
            { status: SlotStatus.AVAILABLE },
            { status: SlotStatus.HELD, heldUntil: { $lt: now } },
          ],
        },
        {
          $set: {
            status: SlotStatus.HELD,
            heldByUserId: userOid,
            heldUntil,
          },
        },
        { session },
      );

      if (updateResult.modifiedCount !== oids.length) {
        throw new SlotUnavailableError(
          `Failed to hold slots. Requested ${oids.length}, but only acquired ${updateResult.modifiedCount}.`,
        );
      }

      return {
        success: true,
        heldCount: updateResult.modifiedCount,
        heldUntil,
      };
    };

    let result;
    if (existingSession) {
      result = await executeHold(existingSession);
    } else {
      result = await withTransaction(this.model.db, executeHold);
    }

    await this.notifyStream(oids, 'UNAVAILABLE');
    return result;
  }

  /**
   * Confirms held/available slots for a completed booking with optimistic state & ownership guard.
   */
  async confirmSlots(
    slotIds: (string | Types.ObjectId)[],
    bookingId: string | Types.ObjectId,
    session?: ClientSession,
    tenantIdOverride?: string | Types.ObjectId,
    guard?: {
      heldByUserId?: string | Types.ObjectId;
      allowExpiredOrAvailable?: boolean;
    },
  ): Promise<{ modifiedCount: number }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const bookingOid = new Types.ObjectId(bookingId);
    const tenantId = tenantIdOverride ? new Types.ObjectId(tenantIdOverride) : this.getTenantId();
    const now = new Date();

    const filter: any = {
      _id: { $in: oids },
      tenantId,
    };

    if (guard) {
      const orConditions: any[] = [{ status: SlotStatus.BOOKED, bookingId: bookingOid }];
      if (guard.heldByUserId) {
        orConditions.push(
          {
            status: SlotStatus.HELD,
            heldByUserId: new Types.ObjectId(guard.heldByUserId),
          },
          {
            status: SlotStatus.HELD,
            heldByUserId: null,
          },
          {
            status: SlotStatus.HELD,
            heldByUserId: { $exists: false },
          },
        );
      }
      if (guard.allowExpiredOrAvailable) {
        orConditions.push(
          { status: SlotStatus.AVAILABLE },
          { status: SlotStatus.HELD, heldUntil: { $lte: now } },
        );
      }
      filter.$or = orConditions;
    }

    const res = await this.model.updateMany(
      filter,
      {
        $set: {
          status: SlotStatus.BOOKED,
          bookingId: bookingOid,
        },
        $unset: {
          heldByUserId: '',
          heldUntil: '',
        },
      },
      { session, bypassTenantGuard: true } as any,
    );

    if (guard && res.matchedCount !== oids.length) {
      throw new SlotUnavailableError(
        `Cannot confirm slots: expected ${oids.length} available/held slots, matched ${res.matchedCount}.`,
      );
    }

    // Immediately broadcast transition to invalidate cache and update live viewers
    await this.notifyStream(oids, 'UNAVAILABLE');

    return { modifiedCount: res.modifiedCount };
  }

  /**
   * Releases slots back to AVAILABLE with optional booking/holder ownership guard.
   */
  async releaseSlots(
    slotIds: (string | Types.ObjectId)[],
    session?: ClientSession,
    tenantIdOverride?: string | Types.ObjectId,
    guard?: {
      bookingId?: string | Types.ObjectId;
      heldByUserId?: string | Types.ObjectId;
    },
  ): Promise<{ modifiedCount: number }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const tenantId = tenantIdOverride ? new Types.ObjectId(tenantIdOverride) : this.getTenantId();

    const filter: any = {
      _id: { $in: oids },
      tenantId,
    };

    if (guard && (guard.bookingId || guard.heldByUserId)) {
      const orConditions: any[] = [];
      if (guard.bookingId) {
        orConditions.push(
          { bookingId: new Types.ObjectId(guard.bookingId) },
          { status: SlotStatus.BOOKED, bookingId: null },
          { status: SlotStatus.BOOKED, bookingId: { $exists: false } },
        );
      }
      if (guard.heldByUserId) {
        orConditions.push(
          {
            status: SlotStatus.HELD,
            heldByUserId: new Types.ObjectId(guard.heldByUserId),
          },
          {
            status: SlotStatus.HELD,
            heldByUserId: null,
          },
          {
            status: SlotStatus.HELD,
            heldByUserId: { $exists: false },
          },
        );
      }
      filter.$or = orConditions;
    }

    const res = await this.model.updateMany(
      filter,
      {
        $set: {
          status: SlotStatus.AVAILABLE,
        },
        $unset: {
          heldByUserId: '',
          heldUntil: '',
          bookingId: '',
          blockReason: '',
          blockId: '',
        },
      },
      { session, bypassTenantGuard: true } as any,
    );

    await this.notifyStream(oids, 'AVAILABLE');

    if (res.modifiedCount > 0 && this.eventEmitter) {
      this.eventEmitter.emit('slots.released', {
        slotIds: oids.map(id => id.toString()),
      });
    }

    return { modifiedCount: res.modifiedCount };
  }

  /**
   * Releases expired holds across the system (can run via cron/worker).
   */
  async releaseExpiredHolds(now = new Date()): Promise<{ releasedCount: number }> {
    const expiredSlots = await this.model
      .find(
        {
          status: SlotStatus.HELD,
          heldUntil: { $lte: now },
        },
        { _id: 1 },
        { bypassTenantGuard: true } as any,
      )
      .lean()
      .exec();

    if (expiredSlots.length === 0) {
      return { releasedCount: 0 };
    }

    const expiredOids = expiredSlots.map(s => s._id as Types.ObjectId);
    const res = await this.model.updateMany(
      {
        _id: { $in: expiredOids },
        status: SlotStatus.HELD,
        heldUntil: { $lte: now },
      },
      {
        $set: {
          status: SlotStatus.AVAILABLE,
        },
        $unset: {
          heldByUserId: '',
          heldUntil: '',
        },
      },
      { bypassTenantGuard: true } as any,
    );

    if (res.modifiedCount > 0) {
      await this.notifyStream(expiredOids, 'AVAILABLE');
      if (this.eventEmitter) {
        this.eventEmitter.emit('slots.released', {
          slotIds: expiredOids.map(id => id.toString()),
        });
      }
    }

    return { releasedCount: res.modifiedCount };
  }

  /**
   * Prunes slots older than retentionDate that are AVAILABLE or BLOCKED.
   * NEVER deletes BOOKED or HELD slots!
   */
  async pruneOldSlots(retentionDate: Date): Promise<{ deletedCount: number }> {
    const res = await this.model.deleteMany(
      {
        startTime: { $lt: retentionDate },
        status: { $in: [SlotStatus.AVAILABLE, SlotStatus.BLOCKED] },
      },
      { bypassTenantGuard: true } as any,
    );

    return { deletedCount: res.deletedCount || 0 };
  }

  private async notifyStream(
    slotIds: Types.ObjectId[],
    state: 'AVAILABLE' | 'UNAVAILABLE',
  ): Promise<void> {
    if (!this.streamService || slotIds.length === 0) return;
    try {
      const slots = await this.model
        .find({ _id: { $in: slotIds } }, null, { bypassTenantGuard: true } as any)
        .select('_id venueId groundId startTime')
        .lean()
        .exec();

      for (const s of slots) {
        const dateStr = format(toZonedTime(s.startTime, DEFAULT_TIMEZONE), 'yyyy-MM-dd');
        await this.streamService.broadcastSlotTransition({
          venueId: s.venueId.toString(),
          groundId: s.groundId.toString(),
          date: dateStr,
          slotId: (s as any)._id.toString(),
          state,
        });
      }
    } catch {
      // Fire-and-forget; never break primary operations
    }
  }
}
