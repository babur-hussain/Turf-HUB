import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { SlotWaitlist, SlotWaitlistDocument } from '../schemas/slot-waitlist.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';

@Injectable()
export class SlotWaitlistRepository extends TenantScopedRepository<SlotWaitlistDocument> {
  constructor(
    @InjectModel(SlotWaitlist.name)
    waitlistModel: Model<SlotWaitlistDocument>,
  ) {
    super(waitlistModel);
  }

  /**
   * Upserts a WAITING waitlist subscription for a slot within its resolved tenant.
   */
  async upsertWaitingEntry(params: {
    tenantId: Types.ObjectId | string;
    venueId: Types.ObjectId | string;
    groundId: Types.ObjectId | string;
    slotId: Types.ObjectId | string;
    userId: Types.ObjectId | string;
    slotStartTime: Date;
    slotEndTime: Date;
  }): Promise<SlotWaitlistDocument> {
    const tenantOid = new Types.ObjectId(params.tenantId);
    const slotOid = new Types.ObjectId(params.slotId);
    const userOid = new Types.ObjectId(params.userId);

    return (await this.model
      .findOneAndUpdate(
        {
          tenantId: tenantOid,
          slotId: slotOid,
          userId: userOid,
        },
        {
          $set: {
            venueId: new Types.ObjectId(params.venueId),
            groundId: new Types.ObjectId(params.groundId),
            slotStartTime: params.slotStartTime,
            slotEndTime: params.slotEndTime,
            status: 'WAITING',
          },
          $unset: { notifiedAt: '' },
        },
        {
          upsert: true,
          new: true,
          bypassTenantGuard: true,
        } as any,
      )
      .exec()) as unknown as SlotWaitlistDocument;
  }

  /**
   * Cancels an existing waitlist subscription for a slot within its resolved tenant.
   */
  async cancelWaitingEntry(
    tenantId: Types.ObjectId | string,
    slotId: Types.ObjectId | string,
    userId: Types.ObjectId | string,
  ): Promise<void> {
    await this.model
      .updateOne(
        {
          tenantId: new Types.ObjectId(tenantId),
          slotId: new Types.ObjectId(slotId),
          userId: new Types.ObjectId(userId),
          status: 'WAITING',
        },
        { $set: { status: 'CANCELLED' } },
        { bypassTenantGuard: true } as any,
      )
      .exec();
  }

  /**
   * Returns active WAITING slotIds for a player at a venue (cross-tenant player query).
   */
  async findActiveSlotIdsForUserAtVenue(
    userId: string | Types.ObjectId,
    venueId: string | Types.ObjectId,
    slotIds?: (string | Types.ObjectId)[],
  ): Promise<string[]> {
    const filter: Record<string, unknown> = {
      userId: new Types.ObjectId(userId),
      venueId: new Types.ObjectId(venueId),
      status: 'WAITING',
    };

    if (slotIds && slotIds.length > 0) {
      filter.slotId = { $in: slotIds.map(id => new Types.ObjectId(id)) };
    }

    const entries = await this.model
      .find(filter, { slotId: 1 }, { bypassTenantGuard: true } as any)
      .lean()
      .exec();

    return entries.map(e => e.slotId.toString());
  }

  /**
   * Atomically claims all WAITING entries for released slots and transitions them to NOTIFIED.
   */
  async claimWaitingEntriesForSlots(
    slotIds: (string | Types.ObjectId)[],
    now = new Date(),
  ): Promise<SlotWaitlistDocument[]> {
    if (slotIds.length === 0) return [];
    const slotOids = slotIds.map(id => new Types.ObjectId(id));

    const waiting = await this.model
      .find(
        {
          slotId: { $in: slotOids },
          status: 'WAITING',
          slotStartTime: { $gt: now },
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .lean()
      .exec();

    if (waiting.length === 0) return [];

    const entryIds = waiting.map(w => w._id);
    await this.model
      .updateMany(
        { _id: { $in: entryIds }, status: 'WAITING' },
        { $set: { status: 'NOTIFIED', notifiedAt: now } },
        { bypassTenantGuard: true } as any,
      )
      .exec();

    return waiting as unknown as SlotWaitlistDocument[];
  }
}
