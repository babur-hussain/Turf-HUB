import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SlotStatus } from '@turfhub/shared';
import { SlotWaitlistService } from '../src/modules/availability/services/slot-waitlist.service';

describe('SlotWaitlistService', () => {
  const venueId = new Types.ObjectId().toHexString();
  const tenantId = new Types.ObjectId().toHexString();
  const groundId = new Types.ObjectId().toHexString();
  const slotId = new Types.ObjectId().toHexString();
  const userId = new Types.ObjectId().toHexString();

  let waitlistRepo: any;
  let slotModel: any;
  let venueModel: any;
  let groundModel: any;
  let eventEmitter: any;
  let service: SlotWaitlistService;

  beforeEach(() => {
    waitlistRepo = {
      upsertWaitingEntry: vi
        .fn()
        .mockResolvedValue({ slotId: new Types.ObjectId(slotId), status: 'WAITING' }),
      cancelWaitingEntry: vi.fn().mockResolvedValue(undefined),
      findActiveSlotIdsForUserAtVenue: vi.fn().mockResolvedValue([slotId]),
      claimWaitingEntriesForSlots: vi.fn().mockResolvedValue([]),
    };
    slotModel = {
      findById: vi.fn(),
    };
    venueModel = {
      find: vi.fn(),
    };
    groundModel = {
      find: vi.fn(),
    };
    eventEmitter = {
      emit: vi.fn(),
    };

    service = new SlotWaitlistService(
      waitlistRepo,
      slotModel,
      venueModel,
      groundModel,
      eventEmitter,
    );
  });

  it('subscribes player to waitlist when future slot is BOOKED', async () => {
    const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

    slotModel.findById.mockReturnValue({
      lean: () => ({
        exec: async () => ({
          _id: new Types.ObjectId(slotId),
          tenantId: new Types.ObjectId(tenantId),
          venueId: new Types.ObjectId(venueId),
          groundId: new Types.ObjectId(groundId),
          startTime,
          endTime,
          status: SlotStatus.BOOKED,
        }),
      }),
    });

    const result = await service.joinWaitlist(userId, venueId, slotId);

    expect(result).toEqual({
      joined: true,
      alreadyAvailable: false,
      slotId,
      status: 'WAITING',
    });
    expect(waitlistRepo.upsertWaitingEntry).toHaveBeenCalledTimes(1);
    expect(waitlistRepo.upsertWaitingEntry.mock.calls[0][0].tenantId.toString()).toBe(tenantId);
  });

  it('returns alreadyAvailable when slot hold has already expired', async () => {
    const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

    slotModel.findById.mockReturnValue({
      lean: () => ({
        exec: async () => ({
          _id: new Types.ObjectId(slotId),
          tenantId: new Types.ObjectId(tenantId),
          venueId: new Types.ObjectId(venueId),
          groundId: new Types.ObjectId(groundId),
          startTime,
          endTime,
          status: SlotStatus.HELD,
          heldUntil: new Date(Date.now() - 60_000),
        }),
      }),
    });

    const result = await service.joinWaitlist(userId, venueId, slotId);
    expect(result.joined).toBe(false);
    expect(result.alreadyAvailable).toBe(true);
    expect(waitlistRepo.upsertWaitingEntry).not.toHaveBeenCalled();
  });

  it('rejects waitlist join when slot is HELD by current user', async () => {
    const startTime = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

    slotModel.findById.mockReturnValue({
      lean: () => ({
        exec: async () => ({
          _id: new Types.ObjectId(slotId),
          tenantId: new Types.ObjectId(tenantId),
          venueId: new Types.ObjectId(venueId),
          groundId: new Types.ObjectId(groundId),
          startTime,
          endTime,
          status: SlotStatus.HELD,
          heldUntil: new Date(Date.now() + 300_000),
          heldByUserId: new Types.ObjectId(userId),
        }),
      }),
    });

    await expect(service.joinWaitlist(userId, venueId, slotId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects when slot does not belong to venueId', async () => {
    slotModel.findById.mockReturnValue({
      lean: () => ({
        exec: async () => ({
          _id: new Types.ObjectId(slotId),
          venueId: new Types.ObjectId(),
          startTime: new Date(Date.now() + 60_000),
          status: SlotStatus.BOOKED,
        }),
      }),
    });

    await expect(service.joinWaitlist(userId, venueId, slotId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('emits waitlist.slot_released events when waiting entries exist for released slots', async () => {
    const slotStartTime = new Date('2026-12-20T13:30:00.000Z'); // 19:00 IST
    waitlistRepo.claimWaitingEntriesForSlots.mockResolvedValue([
      {
        _id: new Types.ObjectId(),
        userId: new Types.ObjectId(userId),
        tenantId: new Types.ObjectId(tenantId),
        venueId: new Types.ObjectId(venueId),
        groundId: new Types.ObjectId(groundId),
        slotId: new Types.ObjectId(slotId),
        slotStartTime,
      },
    ]);

    venueModel.find.mockReturnValue({
      lean: () => ({
        exec: async () => [
          { _id: new Types.ObjectId(venueId), name: 'Sports Arena', timezone: 'Asia/Kolkata' },
        ],
      }),
    });
    groundModel.find.mockReturnValue({
      lean: () => ({
        exec: async () => [{ _id: new Types.ObjectId(groundId), name: 'Pitch 1' }],
      }),
    });

    await service.handleSlotsReleased({ slotIds: [slotId] });

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'waitlist.slot_released',
      expect.objectContaining({
        userId,
        venueId,
        slotId,
        venueName: 'Sports Arena',
        groundName: 'Pitch 1',
        date: '2026-12-20',
      }),
    );
  });
});
