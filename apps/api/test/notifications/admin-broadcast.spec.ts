import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';
import { AdminBroadcastService } from '../../src/modules/notifications/services/admin-broadcast.service';

describe('AdminBroadcastService (Custom Push & Inbox Campaigns)', () => {
  const adminId = new Types.ObjectId().toHexString();
  const user1Id = new Types.ObjectId().toHexString();
  const user2Id = new Types.ObjectId().toHexString();
  const campaignId = new Types.ObjectId();

  let broadcastModel: any;
  let userModel: any;
  let notificationService: any;
  let service: AdminBroadcastService;

  beforeEach(() => {
    broadcastModel = {
      create: vi.fn().mockResolvedValue({ _id: campaignId }),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      countDocuments: vi.fn().mockResolvedValue(1),
      find: vi.fn().mockReturnValue({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: async () => [],
            }),
          }),
        }),
      }),
    };

    userModel = {
      countDocuments: vi.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(9),
      find: vi.fn().mockReturnValue({
        lean: () => ({
          exec: async () => [
            { _id: new Types.ObjectId(user1Id), fcmTokens: ['fcm_tok_1'] },
            { _id: new Types.ObjectId(user2Id), fcmTokens: [] },
          ],
        }),
      }),
    };

    notificationService = {
      dispatch: vi.fn().mockResolvedValue({ deliveryIds: ['del_push_1', 'del_inbox_1'] }),
    };

    service = new AdminBroadcastService(broadcastModel, userModel, notificationService);
  });

  it('previews matched users and push-capable users for an audience filter', async () => {
    const preview = await service.previewAudience({
      targetType: 'CITY',
      city: 'Betul',
    });

    expect(preview).toEqual({ targetedUsers: 12, pushCapableUsers: 9 });
    expect(userModel.countDocuments).toHaveBeenCalledTimes(2);
  });

  it('requires city when targeting CITY audience', async () => {
    await expect(
      service.previewAudience({ targetType: 'CITY', city: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('dispatches custom PUSH + INBOX notifications to all matched recipients and saves campaign summary', async () => {
    const res = await service.sendBroadcast(
      {
        title: 'Weekend Turf Special',
        body: 'Evening floodlight slots are now open for Friday matches!',
        targetType: 'ALL_PLAYERS',
        channels: [NotificationChannel.PUSH, NotificationChannel.INBOX],
        category: NotificationCategory.PROMOTIONS,
        priority: NotificationPriority.NORMAL,
        deepLink: 'turfhub://search',
        androidChannelId: 'promotions',
      },
      { userId: adminId, email: 'admin@turfhub.in' },
    );

    expect(res).toEqual({
      success: true,
      broadcastId: campaignId.toString(),
      targetedUsers: 2,
      pushCapableUsers: 1,
      dispatchedUsers: 2,
      totalDeliveries: 4,
    });

    expect(notificationService.dispatch).toHaveBeenCalledTimes(2);
    expect(notificationService.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'admin.custom.broadcast',
        templateKey: 'admin_custom_broadcast',
        channelsOverride: [NotificationChannel.PUSH, NotificationChannel.INBOX],
        data: expect.objectContaining({
          title: 'Weekend Turf Special',
          deepLink: 'turfhub://search',
          androidChannelId: 'promotions',
        }),
      }),
    );

    expect(broadcastModel.updateOne).toHaveBeenCalledWith(
      { _id: campaignId },
      { $set: { dispatchedCount: 2, status: 'SENT' } },
    );
  });

  it('throws when no active users match the audience', async () => {
    userModel.find.mockReturnValue({
      lean: () => ({
        exec: async () => [],
      }),
    });

    await expect(
      service.sendBroadcast(
        {
          title: 'Notice',
          body: 'Test broadcast message body',
          targetType: 'PUSH_ENABLED',
        },
        { userId: adminId },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
