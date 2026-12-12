import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserRepository } from '../users/repositories/user.repository';
import { UserCacheService } from '../users/services/user-cache.service';
import { FirebaseAdminService, VerifiedFirebaseUser } from '../../firebase/firebase.module';
import { AuditLogService } from '../admin/services/audit-log.service';
import { LogoutDto } from './dto/logout.dto';
import { UserRole, TenantRole } from '@turfhub/shared';
import { isConfiguredAdminEmail } from '../../common/utils/admin-email.util';

export interface UserSessionProfile {
  id: string;
  firebaseUid: string;
  name: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  roles: UserRole[];
  memberships: Array<{ tenantId: string; role: TenantRole }>;
  status: string;
  phoneVerified: boolean;
  preferredSports: string[];
  preferredCity?: string;
  lastLoginAt?: Date;
  isNewUser: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly auditLog: AuditLogService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /**
   * Initializes or updates a session from a verified Firebase token.
   * Safe for concurrent invocations.
   */
  async createOrUpdateSession(firebaseUser: VerifiedFirebaseUser): Promise<UserSessionProfile> {
    const { user, isNew } = await this.userRepo.upsertFirebaseUser({
      firebaseUid: firebaseUser.uid,
      phone: firebaseUser.phone_number,
      email: firebaseUser.email_verified === true ? firebaseUser.email : undefined,
      emailVerified: Boolean(firebaseUser.email_verified),
      name: firebaseUser.name,
      avatarUrl: firebaseUser.picture,
    });

    const isDevOrMock = process.env.NODE_ENV !== 'production';
    const isAdminEmail = isConfiguredAdminEmail(
      this.config?.get<string>('ADMIN_EMAILS'),
      firebaseUser.email || user.email,
      Boolean(firebaseUser.email_verified) || isDevOrMock,
    );
    if (isAdminEmail && !user.roles.includes(UserRole.ADMIN)) {
      user.roles = Array.from(new Set([...(user.roles || []), UserRole.ADMIN]));
      if (typeof this.userRepo.updateRoles === 'function') {
        await this.userRepo.updateRoles(user.id.toString(), user.roles);
      }
    }

    const memberships = (user.memberships || []).map(m => ({
      tenantId: m.tenantId.toString(),
      role: m.role,
    }));

    // Cache the user
    await this.userCache.set(user.firebaseUid, {
      userId: user.id.toString(),
      firebaseUid: user.firebaseUid,
      phone: user.phone,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      roles: user.roles,
      memberships,
      status: user.status,
      deletedAt: user.deletedAt ? user.deletedAt.toISOString() : null,
      phoneVerified: Boolean(user.phone || firebaseUser.phone_number),
    });

    if (isNew) {
      await this.auditLog.record({
        actorId: user.id,
        action: 'USER_REGISTERED',
        entity: 'User',
        entityId: user.id.toString(),
        after: {
          phone: user.phone,
          roles: user.roles,
        },
      });
    }

    return {
      id: user.id.toString(),
      firebaseUid: user.firebaseUid,
      name: user.name,
      phone: user.phone,
      email: user.email,
      avatarUrl: user.avatarUrl,
      roles: user.roles,
      memberships,
      status: user.status,
      phoneVerified: Boolean(user.phone || firebaseUser.phone_number),
      preferredSports: user.preferredSports || [],
      preferredCity: user.preferredCity,
      lastLoginAt: user.lastLoginAt,
      isNewUser: isNew,
    };
  }

  /**
   * Logs out user: unregisters FCM token and revokes tokens if allDevices=true.
   */
  async logout(
    user: { userId: string; firebaseUid: string },
    dto: LogoutDto,
    ip?: string,
    userAgent?: string,
  ): Promise<{ success: boolean; message: string }> {
    if (dto.fcmToken) {
      await this.userRepo.removeFcmToken(user.userId, dto.fcmToken);
    }

    if (dto.allDevices) {
      await this.firebaseAdmin.revokeRefreshTokens(user.firebaseUid);
      await this.userCache.invalidate(user.firebaseUid);

      await this.auditLog.record({
        actorId: user.userId,
        action: 'USER_LOGOUT_ALL_DEVICES',
        entity: 'User',
        entityId: user.userId,
        ip,
        userAgent,
      });

      return {
        success: true,
        message: 'Successfully logged out and revoked sessions across all devices.',
      };
    }

    return {
      success: true,
      message: 'Successfully logged out of current session.',
    };
  }
}
