import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NotificationsController } from '../../src/modules/notifications/controllers/notifications.controller';
import { Types } from 'mongoose';
import { NotFoundException } from '@nestjs/common';

describe('In-App Inbox & Realtime SSE Stream', () => {
  let notificationModel: any;
  let redisClient: any;
  let controller: NotificationsController;

  const userA = new Types.ObjectId().toString();
  const userB = new Types.ObjectId().toString();

  beforeEach(() => {
    notificationModel = {
      find: vi.fn(),
      countDocuments: vi.fn(),
      findOneAndUpdate: vi.fn(),
      updateMany: vi.fn(),
      findOneAndDelete: vi.fn(),
    };
    redisClient = {
      publish: vi.fn(),
      duplicate: vi.fn().mockReturnValue({
        connect: vi.fn(),
        subscribe: vi.fn(),
        unsubscribe: vi.fn(),
        disconnect: vi.fn(),
      }),
    };

    controller = new NotificationsController(notificationModel, redisClient);
  });

  describe('Inbox Querying & Cross-User Isolation', () => {
    it('should query notifications strictly scoped to caller userId', async () => {
      const leanMock = vi
        .fn()
        .mockResolvedValue([
          { _id: new Types.ObjectId(), title: 'Booking Confirmed', read: false },
        ]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const sortMock = vi.fn().mockReturnValue({ limit: limitMock });
      notificationModel.find.mockReturnValue({ sort: sortMock });

      const req = { user: { userId: userA } };
      const res = await controller.getNotifications(req, { limit: 10 });

      expect(notificationModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: new Types.ObjectId(userA),
        }),
      );
      expect(res.items).toHaveLength(1);
    });

    it('should support cursor pagination and unreadOnly filter', async () => {
      const cursorId = new Types.ObjectId().toString();
      const leanMock = vi.fn().mockResolvedValue([]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const sortMock = vi.fn().mockReturnValue({ limit: limitMock });
      notificationModel.find.mockReturnValue({ sort: sortMock });

      const req = { user: { userId: userA } };
      await controller.getNotifications(req, {
        cursor: cursorId,
        unreadOnly: true,
        limit: 15,
      });

      expect(notificationModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: new Types.ObjectId(userA),
          _id: { $lt: new Types.ObjectId(cursorId) },
          read: false,
        }),
      );
    });
  });

  describe('Unread Count & Realtime Notifications', () => {
    it('should return unread count for calling user', async () => {
      notificationModel.countDocuments.mockResolvedValue(4);

      const req = { user: { userId: userA } };
      const res = await controller.getUnreadCount(req);

      expect(res).toEqual({ unreadCount: 4 });
      expect(notificationModel.countDocuments).toHaveBeenCalledWith({
        userId: new Types.ObjectId(userA),
        read: false,
      });
    });
  });

  describe('Mark as Read & Delete Isolation', () => {
    it('should mark notification as read and publish updated badge to Redis', async () => {
      const notifId = new Types.ObjectId().toString();
      notificationModel.findOneAndUpdate.mockResolvedValue({
        _id: notifId,
        userId: new Types.ObjectId(userA),
        read: true,
      });
      notificationModel.countDocuments.mockResolvedValue(2);

      const req = { user: { userId: userA } };
      const res = await controller.markAsRead(req, notifId);

      expect(res.read).toBe(true);
      expect(notificationModel.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: new Types.ObjectId(notifId), userId: new Types.ObjectId(userA) },
        { $set: { read: true, readAt: expect.any(Date) } },
        { new: true },
      );
      expect(redisClient.publish).toHaveBeenCalledWith(
        `notifications:unread:${userA}`,
        JSON.stringify({ unreadCount: 2 }),
      );
    });

    it('should throw NotFoundException if user tries to mark another user notification', async () => {
      const notifId = new Types.ObjectId().toString();
      notificationModel.findOneAndUpdate.mockResolvedValue(null);

      const req = { user: { userId: userB } };
      await expect(controller.markAsRead(req, notifId)).rejects.toThrow(NotFoundException);
    });

    it('should mark all notifications as read for caller', async () => {
      notificationModel.updateMany.mockResolvedValue({ modifiedCount: 5 });
      notificationModel.countDocuments.mockResolvedValue(0);

      const req = { user: { userId: userA } };
      const res = await controller.markAllRead(req);

      expect(res).toEqual({ success: true });
      expect(notificationModel.updateMany).toHaveBeenCalledWith(
        { userId: new Types.ObjectId(userA), read: false },
        { $set: { read: true, readAt: expect.any(Date) } },
      );
      expect(redisClient.publish).toHaveBeenCalledWith(
        `notifications:unread:${userA}`,
        JSON.stringify({ unreadCount: 0 }),
      );
    });
  });
});
