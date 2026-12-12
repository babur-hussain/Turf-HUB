import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Reflector } from '@nestjs/core';
import { UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { FirebaseAuthGuard } from '../src/common/guards/firebase-auth.guard';
import { UserRole, UserStatus } from '@turfhub/shared';

describe('FirebaseAuthGuard', () => {
  let guard: FirebaseAuthGuard;
  let reflector: Reflector;
  let mockFirebaseAdmin: any;
  let mockUserRepo: any;
  let mockUserCache: any;
  let mockConfig: any;

  beforeEach(() => {
    reflector = new Reflector();
    mockFirebaseAdmin = {
      verifyIdToken: vi.fn(),
      verifyAppCheckToken: vi.fn(),
    };
    mockUserRepo = {
      findByFirebaseUid: vi.fn(),
    };
    mockUserCache = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(undefined),
    };
    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'FIREBASE_CHECK_REVOKED') return false;
        if (key === 'APP_CHECK_ENFORCE') return false;
        if (key === 'ADMIN_EMAILS') return 'admin@turfhub.in';
        return null;
      }),
    };

    guard = new FirebaseAuthGuard(
      reflector,
      mockFirebaseAdmin,
      mockUserRepo,
      mockUserCache,
      mockConfig,
    );
  });

  function createMockContext(
    headers: Record<string, string> = {},
    path = '/v1/me',
    method = 'GET',
  ) {
    const request: any = {
      headers,
      url: path,
      originalUrl: path,
      method,
    };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as any;
  }

  it('allows public routes to bypass authentication', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    const ctx = createMockContext();
    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('throws 401 when Authorization header is missing', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const ctx = createMockContext({});
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws 401 when Authorization header does not start with Bearer', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    const ctx = createMockContext({ authorization: 'Basic 123456' });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('throws 401 with AUTH_TOKEN_EXPIRED on expired token', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockRejectedValue(new Error('Firebase ID token has expired.'));
    const ctx = createMockContext({ authorization: 'Bearer expired_token' });

    try {
      await guard.canActivate(ctx);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(UnauthorizedException);
      expect(err.getResponse().code).toBe('AUTH_TOKEN_EXPIRED');
    }
  });

  it('throws 401 with AUTH_TOKEN_REVOKED on revoked token', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockRejectedValue(
      new Error('Firebase ID token has been revoked.'),
    );
    const ctx = createMockContext({ authorization: 'Bearer revoked_token' });

    try {
      await guard.canActivate(ctx);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(UnauthorizedException);
      expect(err.getResponse().code).toBe('AUTH_TOKEN_REVOKED');
    }
  });

  it('throws 403 with USER_BLOCKED when user status is BLOCKED', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockResolvedValue({ uid: 'user_blocked' });
    mockUserCache.get.mockResolvedValue({
      userId: 'u1',
      firebaseUid: 'user_blocked',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.BLOCKED,
    });

    const ctx = createMockContext({ authorization: 'Bearer valid_token' });

    try {
      await guard.canActivate(ctx);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse().code).toBe('USER_BLOCKED');
    }
  });

  it('throws 403 with USER_DEACTIVATED when user is soft-deleted', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockResolvedValue({ uid: 'user_deleted' });
    mockUserCache.get.mockResolvedValue({
      userId: 'u2',
      firebaseUid: 'user_deleted',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.ACTIVE,
      deletedAt: new Date().toISOString(),
    });

    const ctx = createMockContext({ authorization: 'Bearer valid_token' });

    try {
      await guard.canActivate(ctx);
      expect.fail('Should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(ForbiddenException);
      expect(err.getResponse().code).toBe('USER_DEACTIVATED');
    }
  });

  it('attaches req.user on valid token and active user', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockResolvedValue({
      uid: 'user_active',
      phone_number: '+919876543210',
    });
    mockUserCache.get.mockResolvedValue({
      userId: 'u3',
      firebaseUid: 'user_active',
      phone: '+919876543210',
      name: 'John Doe',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.ACTIVE,
      deletedAt: null,
    });

    const ctx = createMockContext({ authorization: 'Bearer valid_token' });
    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    const req = ctx.switchToHttp().getRequest();
    expect(req.user).toBeDefined();
    expect(req.user.userId).toBe('u3');
    expect(req.user.phoneVerified).toBe(true);
  });

  it('grants ADMIN role when email is verified and matches configured administrator email', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockResolvedValue({
      uid: 'admin_google_uid',
      email: 'admin@turfhub.in',
      email_verified: true,
    });
    mockUserCache.get.mockResolvedValue({
      userId: 'u_admin',
      firebaseUid: 'admin_google_uid',
      email: 'admin@turfhub.in',
      name: 'Platform Admin',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.ACTIVE,
      deletedAt: null,
    });
    mockUserRepo.updateRoles = vi.fn().mockResolvedValue(undefined);

    const ctx = createMockContext({ authorization: 'Bearer valid_token' });
    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    const req = ctx.switchToHttp().getRequest();
    expect(req.user.roles).toContain(UserRole.ADMIN);
    expect(mockUserRepo.updateRoles).toHaveBeenCalledWith('u_admin', [
      UserRole.PLAYER,
      UserRole.ADMIN,
    ]);
  });

  it('does not promote any hardcoded default email to ADMIN when ADMIN_EMAILS is unset', async () => {
    mockConfig.get.mockImplementation((key: string) => {
      if (key === 'FIREBASE_CHECK_REVOKED') return false;
      if (key === 'APP_CHECK_ENFORCE') return false;
      return undefined;
    });
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    mockFirebaseAdmin.verifyIdToken.mockResolvedValue({
      uid: 'random_uid',
      email: 'baburhussin660@gmail.com',
      email_verified: true,
    });
    mockUserCache.get.mockResolvedValue({
      userId: 'u_nonadmin',
      firebaseUid: 'random_uid',
      email: 'baburhussin660@gmail.com',
      roles: [UserRole.PLAYER],
      memberships: [],
      status: UserStatus.ACTIVE,
      deletedAt: null,
    });
    mockUserRepo.updateRoles = vi.fn().mockResolvedValue(undefined);

    const ctx = createMockContext({ authorization: 'Bearer valid_token' });
    const result = await guard.canActivate(ctx);

    expect(result).toBe(true);
    const req = ctx.switchToHttp().getRequest();
    expect(req.user.roles).not.toContain(UserRole.ADMIN);
    expect(mockUserRepo.updateRoles).not.toHaveBeenCalled();
  });

  it('does not grant ADMIN role in production when email_verified is false', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      mockFirebaseAdmin.verifyIdToken.mockResolvedValue({
        uid: 'spoofed_uid',
        email: 'admin@turfhub.in',
        email_verified: false,
      });
      mockUserCache.get.mockResolvedValue({
        userId: 'u_unverified',
        firebaseUid: 'spoofed_uid',
        email: 'admin@turfhub.in',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
        deletedAt: null,
      });
      mockUserRepo.updateRoles = vi.fn().mockResolvedValue(undefined);

      const ctx = createMockContext({ authorization: 'Bearer valid_token' });
      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      const req = ctx.switchToHttp().getRequest();
      expect(req.user.roles).not.toContain(UserRole.ADMIN);
      expect(mockUserRepo.updateRoles).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
