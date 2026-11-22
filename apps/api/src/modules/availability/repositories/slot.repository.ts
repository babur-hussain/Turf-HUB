import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SlotStatus, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { Slot, SlotDocument } from '../schemas/slot.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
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
  ) {
    super(slotModel);
  }

  /**
   * Generates bookable discrete slots between fromDate and toDate based on operating hours.
   * Converts local venue operating hours to UTC timestamps.
   * Inserts with ordered:false to safely ignore existing slots (idempotent).
   */
  async generateSlots(
    groundId: string | Types.ObjectId,
    fromDate: Date,
    toDate: Date,
  ): Promise<{ generatedCount: number }> {
    const groundOid = new Types.ObjectId(groundId);
    const ground = await this.groundModel.findOne({
      _id: groundOid,
      tenantId: this.getTenantId(),
    }).exec();

    if (!ground) {
      throw new Error(`Ground not found: ${groundId}`);
    }

    const venue = await this.venueModel.findOne({
      _id: ground.venueId,
      tenantId: this.getTenantId(),
    }).exec();

    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const durationMinutes = ground.slotDurationMinutes || 60;
    const bufferMinutes = ground.bufferMinutes || 0;
    const totalSlotMinutes = durationMinutes + bufferMinutes;

    const slotsToInsert: Partial<Slot>[] = [];

    // Iterate through calendar days
    const currentDay = new Date(fromDate);
    while (currentDay <= toDate) {
      const zonedDay = toZonedTime(currentDay, timezone);
      const dayOfWeek = zonedDay.getDay(); // 0 = Sunday, 6 = Saturday
      const dateStr = format(zonedDay, 'yyyy-MM-dd', { timeZone: timezone });

      const opHour = ground.operatingHours.find(h => h.dayOfWeek === dayOfWeek);
      if (opHour) {
        const [openHour, openMin] = opHour.open.split(':').map(Number);
        const [closeHour, closeMin] = opHour.close.split(':').map(Number);

        let currentMinute = (openHour || 0) * 60 + (openMin || 0);
        const endMinute = (closeHour || 0) * 60 + (closeMin || 0);

        while (currentMinute + durationMinutes <= endMinute) {
          const slotStartH = Math.floor(currentMinute / 60);
          const slotStartM = currentMinute % 60;
          const slotEndH = Math.floor((currentMinute + durationMinutes) / 60);
          const slotEndM = (currentMinute + durationMinutes) % 60;

          const startStr = `${dateStr} ${String(slotStartH).padStart(2, '0')}:${String(slotStartM).padStart(2, '0')}:00`;
          const endStr = `${dateStr} ${String(slotEndH).padStart(2, '0')}:${String(slotEndM).padStart(2, '0')}:00`;

          const utcStart = fromZonedTime(startStr, timezone);
          const utcEnd = fromZonedTime(endStr, timezone);

          slotsToInsert.push({
            tenantId: this.getTenantId(),
            venueId: ground.venueId,
            groundId: ground._id as Types.ObjectId,
            startTime: utcStart,
            endTime: utcEnd,
            status: SlotStatus.AVAILABLE,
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
      const inserted = await this.model.insertMany(slotsToInsert, { ordered: false });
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
   * Holds a set of slots for a user inside an atomic MongoDB transaction.
   * If any slot is not available, the entire transaction aborts and throws SlotUnavailableError.
   */
  async holdSlots(
    slotIds: (string | Types.ObjectId)[],
    userId: string | Types.ObjectId,
    holdSeconds = 600,
  ): Promise<{ success: boolean; heldCount: number; heldUntil: Date }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const userOid = new Types.ObjectId(userId);
    const now = new Date();
    const heldUntil = new Date(now.getTime() + holdSeconds * 1000);
    const tenantId = this.getTenantId();

    return withTransaction(this.model.db, async (session: ClientSession) => {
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
    });
  }

  /**
   * Confirms held slots for a completed booking.
   */
  async confirmSlots(
    slotIds: (string | Types.ObjectId)[],
    bookingId: string | Types.ObjectId,
    session?: ClientSession,
  ): Promise<{ modifiedCount: number }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const bookingOid = new Types.ObjectId(bookingId);
    const tenantId = this.getTenantId();

    const res = await this.model.updateMany(
      {
        _id: { $in: oids },
        tenantId,
      },
      {
        $set: {
          status: SlotStatus.BOOKED,
          bookingId: bookingOid,
        },
      },
      { session },
    );

    return { modifiedCount: res.modifiedCount };
  }

  /**
   * Releases slots back to AVAILABLE.
   */
  async releaseSlots(
    slotIds: (string | Types.ObjectId)[],
    session?: ClientSession,
  ): Promise<{ modifiedCount: number }> {
    const oids = slotIds.map(id => new Types.ObjectId(id));
    const tenantId = this.getTenantId();

    const res = await this.model.updateMany(
      {
        _id: { $in: oids },
        tenantId,
      },
      {
        $set: {
          status: SlotStatus.AVAILABLE,
          heldByUserId: undefined,
          heldUntil: undefined,
          bookingId: undefined,
          blockReason: undefined,
        },
      },
      { session },
    );

    return { modifiedCount: res.modifiedCount };
  }

  /**
   * Releases expired holds across the system (can run via cron/worker).
   */
  async releaseExpiredHolds(now = new Date()): Promise<{ releasedCount: number }> {
    const res = await this.model.updateMany(
      {
        status: SlotStatus.HELD,
        heldUntil: { $lte: now },
      },
      {
        $set: {
          status: SlotStatus.AVAILABLE,
          heldByUserId: undefined,
          heldUntil: undefined,
        },
      },
      { bypassTenantGuard: true } as any,
    );

    return { releasedCount: res.modifiedCount };
  }
}
