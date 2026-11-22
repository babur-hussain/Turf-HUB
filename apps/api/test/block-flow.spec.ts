import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AdminUsersService } from '../src/modules/admin/services/admin-users.service';
import { UserCacheService } from '../src/modules/users/services/user-cache.service';
import { ConfigService } from '@nestjs/config';
import { UserRole, UserStatus } from '@turfhub/shared';

describe('User Block Flow & Immediate Invalidation', () => {
  let adminUsersService: AdminUsersService;
  let userCache: UserCacheService;
  let mockUserRepo: any;
  let mockFirebaseAdmin: any;
  let mockAuditLog: any;

  beforeEach(() => {
    const configService = new ConfigService();
    userCache = new UserCacheService(configService);

    mockUserRepo = {
      findById: vi.fn(),
      updateStatus: vi.fn(),
    };

    mockFirebaseAdmin = {
      revokeRefreshTokens: vi.fn().mockResolvedValue(undefined),
    };

    mockAuditLog = {
      record: vi.fn().mockResolvedValue({}),
    };

    adminUsersService = new AdminUsersService(
      mockUserRepo,
      userCache,
      mockFirebaseAdmin,
      mockAuditLog,
    );
  });

  it('immediately invalidates user cache and revokes refresh tokens on block', async () => {
    const targetUserId = 'target_user_123';
    const targetFirebaseUid = 'fb_target_user_123';

    mockUserRepo.findById.mockResolvedValue({
      id: targetUserId,
      firebaseUid: targetFirebaseUid,
      name: 'Bad Actor',
      roles: [UserRole.PLAYER],
      status: UserStatus.ACTIVE,
    });

    // 1. Populate cache
    await userCache.set(targetFirebaseUid, {
      userId: targetUserId,
      firebaseUid: targetFirebaseUid,
      name: 'Bad Actor',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.ACTIVE,
      phoneVerified: true,
    });

    // Verify it is cached
    let cached = await userCache.get(targetFirebaseUid);
    expect(cached).not.toBeNull();
    expect(cached?.status).toBe(UserStatus.ACTIVE);

    // 2. Admin blocks the user
    const blockRes = await adminUsersService.blockUser(
      'admin_user_999',
      targetUserId,
      'Suspicious booking fraud',
      '127.0.0.1',
      'Chrome',
    );

    expect(blockRes.success).toBe(true);
    expect(mockUserRepo.updateStatus).toHaveBeenCalledWith(targetUserId, UserStatus.BLOCKED);
    expect(mockFirebaseAdmin.revokeRefreshTokens).toHaveBeenCalledWith(targetFirebaseUid);
    expect(mockAuditLog.record).toHaveBeenCalled();

    // 3. Verify cache is IMMEDIATELY invalidated (does not serve stale active status)
    cached = await userCache.get(targetFirebaseUid);
    expect(cached).toBeNull();
  });
});
