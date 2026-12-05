import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Logger,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UserRepository } from './repositories/user.repository';
import { UserCacheService } from './services/user-cache.service';
import { FirebaseAdminService } from '../../firebase/firebase.module';
import { AuditLogService } from '../admin/services/audit-log.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { Tenant, TenantDocument } from '../tenants/schemas/tenant.schema';
import { Booking, BookingDocument } from '../bookings/schemas/booking.schema';
import { BookingStatus, TenantStatus } from '@turfhub/shared';
import { MatchRepository } from '../scoring/repositories/match.repository';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly auditLog: AuditLogService,
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<BookingDocument>,
    @Optional()
    @Inject(forwardRef(() => MatchRepository))
    private readonly matchRepo?: MatchRepository,
  ) {}

  async getProfile(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User profile not found',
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
      memberships: (user.memberships || []).map(m => ({
        tenantId: m.tenantId.toString(),
        role: m.role,
      })),
      status: user.status,
      phoneVerified: Boolean(user.phone),
      preferredSports: user.preferredSports || [],
      preferredCity: user.preferredCity,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    if (dto.phone) {
      const currentUser = await this.userRepo.findById(userId);
      if (currentUser?.phone && currentUser.phone !== dto.phone.trim()) {
        throw new ForbiddenException({
          code: 'PHONE_CHANGE_REQUIRES_OTP',
          message: 'Existing verified phone number cannot be overwritten without OTP verification.',
        });
      }
      const cleanPhone = dto.phone.trim();
      const existing = await this.userRepo.findByPhone(cleanPhone);
      if (existing && existing.id.toString() !== userId) {
        throw new ConflictException({
          code: 'PHONE_ALREADY_EXISTS',
          message: 'This mobile number is already linked to another account',
        });
      }
    }
    const updated = await this.userRepo.updateProfile(userId, dto);
    if (!updated) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User profile not found',
      });
    }

    await this.userCache.invalidate(updated.firebaseUid);

    return {
      id: updated.id.toString(),
      name: updated.name,
      phone: updated.phone,
      email: updated.email,
      avatarUrl: updated.avatarUrl,
      preferredSports: updated.preferredSports || [],
      preferredCity: updated.preferredCity,
      roles: updated.roles,
      memberships: updated.memberships,
      status: updated.status,
      phoneVerified: Boolean(updated.phone),
    };
  }

  async addFcmToken(userId: string, dtoOrToken: any) {
    const token = typeof dtoOrToken === 'string' ? dtoOrToken : dtoOrToken.token;
    const details =
      typeof dtoOrToken === 'string'
        ? undefined
        : {
            platform: dtoOrToken.platform,
            appVersion: dtoOrToken.appVersion,
            appId: dtoOrToken.appId,
            locale: dtoOrToken.locale,
          };
    await this.userRepo.addFcmToken(userId, token, details);
    return { success: true };
  }

  async removeFcmToken(userId: string, token: string) {
    await this.userRepo.removeFcmToken(userId, token);
    return { success: true };
  }

  /**
   * DPDP Compliance Account Deletion Request.
   * Validates that user owns no ACTIVE tenant and has no upcoming confirmed bookings.
   */
  async deleteAccount(
    userId: string,
    ip?: string,
    userAgent?: string,
  ): Promise<{ success: boolean; message: string }> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User profile not found',
      });
    }

    // 1. Refuse if user owns an ACTIVE tenant
    const activeTenant = await this.tenantModel
      .findOne({
        ownerUserId: user.id,
        status: TenantStatus.ACTIVE,
      })
      .exec();

    if (activeTenant) {
      throw new ConflictException({
        code: 'ACTIVE_TENANT_OWNER',
        message:
          'Cannot delete account while owning an active turf business. Please transfer ownership or close your venue first.',
      });
    }

    // 2. Refuse if user has upcoming confirmed bookings
    const upcomingBooking = await this.bookingModel
      .findOne({
        userId: user.id,
        status: BookingStatus.CONFIRMED,
        startTime: { $gt: new Date() },
      })
      .exec();

    if (upcomingBooking) {
      throw new ConflictException({
        code: 'UPCOMING_BOOKINGS_EXIST',
        message:
          'Cannot delete account with upcoming confirmed bookings. Please cancel or complete your bookings first.',
      });
    }

    // 3. Soft-delete user
    await this.userRepo.softDelete(userId);

    // 4. Revoke Firebase tokens & invalidate Redis cache
    await this.firebaseAdmin.revokeRefreshTokens(user.firebaseUid);
    await this.userCache.invalidate(user.firebaseUid);

    // 5. Record audit log
    await this.auditLog.record({
      actorId: user.id,
      action: 'USER_DELETION_REQUESTED',
      entity: 'User',
      entityId: user.id.toString(),
      ip,
      userAgent,
      after: {
        scheduledAnonymizationInDays: 30,
      },
    });

    this.logger.log(`User ${userId} requested DPDP account deletion. Marked as soft-deleted.`);

    return {
      success: true,
      message:
        'Your account has been scheduled for permanent deletion. Your data will be anonymized after the retention period.',
    };
  }

  /**
   * DPDP Data Portability Export
   */
  async exportData(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const bookings = await this.bookingModel
      .find({ userId: user.id }, null, { bypassTenantGuard: true })
      .lean();

    const matches = this.matchRepo
      ? await this.matchRepo.findMatchesByParticipantUserId(userId)
      : [];

    return {
      exportedAt: new Date(),
      user: {
        id: user.id.toString(),
        name: user.name,
        phone: user.phone,
        email: user.email,
        preferredSports: user.preferredSports,
        preferredCity: user.preferredCity,
        createdAt: user.createdAt,
      },
      bookings: bookings.map(b => ({
        id: b._id.toString(),
        bookingCode: b.bookingCode,
        startTime: b.startTime,
        endTime: b.endTime,
        status: b.status,
        totalPaise: b.pricing?.totalPaise || 0,
        createdAt: b.createdAt,
      })),
      matches: matches.map(m => {
        const me = (m.participants || []).find(p => p.userId?.toString() === userId);
        return {
          id: m._id.toString(),
          sport: m.sport,
          variant: m.variant,
          title: m.title,
          status: m.status,
          scheduledAt: m.scheduledAt,
          startedAt: m.startedAt,
          endedAt: m.endedAt,
          participant: me
            ? {
                participantId: me.participantId,
                displayName: me.displayName,
                teamId: me.teamId,
                role: me.role,
              }
            : null,
          participantStats: me
            ? (m.state as any)?.participantStats?.[me.participantId] || null
            : null,
          result: m.result || null,
        };
      }),
    };
  }

  /**
   * Revoke active sessions across all devices
   */
  async revokeSessions(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    await this.firebaseAdmin.revokeRefreshTokens(user.firebaseUid);
    await this.userCache.invalidate(user.firebaseUid);
    return { success: true, message: 'All active sessions have been revoked' };
  }

  /**
   * Update WhatsApp notification consent preference
   */
  async updateWhatsAppConsent(
    userId: string,
    dto: { granted: boolean; source?: string },
    ip?: string,
  ): Promise<{ granted: boolean; grantedAt?: Date; revokedAt?: Date }> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const now = new Date();
    if (dto.granted) {
      user.whatsappConsent = {
        granted: true,
        grantedAt: now,
        source: dto.source || 'SETTINGS',
        ip,
      };
    } else {
      user.whatsappConsent = {
        granted: false,
        revokedAt: now,
        source: dto.source || 'SETTINGS',
        ip,
      };
    }

    await user.save();
    await this.userCache.invalidate(user.firebaseUid);
    return {
      granted: user.whatsappConsent.granted,
      grantedAt: user.whatsappConsent.grantedAt,
      revokedAt: user.whatsappConsent.revokedAt,
    };
  }
}
