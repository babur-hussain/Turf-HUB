import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { UsersService } from '../src/modules/users/users.service';
import { UserCacheService } from '../src/modules/users/services/user-cache.service';
import { ConfigService } from '@nestjs/config';
import { UserRole, UserStatus, TenantStatus, BookingStatus } from '@turfhub/shared';

describe('DPDP Account Deletion Refusal Rules', () => {
  let usersService: UsersService;
  let mockUserRepo: any;
  let mockTenantModel: any;
  let mockBookingModel: any;
  let mockFirebaseAdmin: any;
  let mockAuditLog: any;

  beforeEach(() => {
    const config = new ConfigService();
    const userCache = new UserCacheService(config);

    mockUserRepo = {
      findById: vi.fn(),
      softDelete: vi.fn(),
    };

    mockTenantModel = {
      findOne: vi.fn(),
    };

    mockBookingModel = {
      findOne: vi.fn(),
    };

    mockFirebaseAdmin = {
      revokeRefreshTokens: vi.fn().mockResolvedValue(undefined),
    };

    mockAuditLog = {
      record: vi.fn().mockResolvedValue({}),
    };

    usersService = new UsersService(
      mockUserRepo,
      userCache,
      mockFirebaseAdmin,
      mockAuditLog,
      mockTenantModel as any,
      mockBookingModel as any,
    );
  });

  it('refuses deletion with ACTIVE_TENANT_OWNER when user owns an ACTIVE turf venue', async () => {
    const userId = 'user_turf_owner';
    mockUserRepo.findById.mockResolvedValue({
      id: userId,
      firebaseUid: 'fb_owner',
      roles: [UserRole.OWNER],
      status: UserStatus.ACTIVE,
    });

    mockTenantModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        id: 'tenant_1',
        ownerUserId: userId,
        status: TenantStatus.ACTIVE,
      }),
    });

    try {
      await usersService.deleteAccount(userId);
      expect.fail('Should have refused deletion');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse().code).toBe('ACTIVE_TENANT_OWNER');
    }
  });

  it('refuses deletion with UPCOMING_BOOKINGS_EXIST when user has future confirmed bookings', async () => {
    const userId = 'user_with_booking';
    mockUserRepo.findById.mockResolvedValue({
      id: userId,
      firebaseUid: 'fb_player_booking',
      roles: [UserRole.PLAYER],
      status: UserStatus.ACTIVE,
    });

    // No active tenant
    mockTenantModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    });

    // Has future booking
    mockBookingModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue({
        id: 'booking_123',
        userId,
        status: BookingStatus.CONFIRMED,
        startTime: new Date(Date.now() + 86400000),
      }),
    });

    try {
      await usersService.deleteAccount(userId);
      expect.fail('Should have refused deletion');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ConflictException);
      expect(err.getResponse().code).toBe('UPCOMING_BOOKINGS_EXIST');
    }
  });

  it('soft-deletes user, revokes sessions, and records audit log when obligations are clear', async () => {
    const userId = 'clear_user';
    mockUserRepo.findById.mockResolvedValue({
      id: userId,
      firebaseUid: 'fb_clear_user',
      roles: [UserRole.PLAYER],
      status: UserStatus.ACTIVE,
    });

    mockTenantModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    });

    mockBookingModel.findOne.mockReturnValue({
      exec: vi.fn().mockResolvedValue(null),
    });

    mockUserRepo.softDelete.mockResolvedValue({
      id: userId,
      status: UserStatus.BLOCKED,
      deletedAt: new Date(),
    });

    const res = await usersService.deleteAccount(userId, '127.0.0.1', 'Mozilla');

    expect(res.success).toBe(true);
    expect(mockUserRepo.softDelete).toHaveBeenCalledWith(userId);
    expect(mockFirebaseAdmin.revokeRefreshTokens).toHaveBeenCalledWith('fb_clear_user');
    expect(mockAuditLog.record).toHaveBeenCalled();
  });
});
