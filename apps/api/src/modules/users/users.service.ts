import {
  BadRequestException,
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
import { Model, Types } from 'mongoose';
import { UserRepository } from './repositories/user.repository';
import { UserCacheService } from './services/user-cache.service';
import { FirebaseAdminService } from '../../firebase/firebase.module';
import { AuditLogService } from '../admin/services/audit-log.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { Tenant, TenantDocument } from '../tenants/schemas/tenant.schema';
import { Booking, BookingDocument } from '../bookings/schemas/booking.schema';
import { Venue, VenueDocument } from '../venues/schemas/venue.schema';
import { BookingStatus, TenantStatus, VenueStatus } from '@turfhub/shared';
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
    @InjectModel(Venue.name)
    private readonly venueModel?: Model<VenueDocument>,
    @Optional()
    @Inject(forwardRef(() => MatchRepository))
    private readonly matchRepo?: MatchRepository,
  ) {}

  private serializeProfile(user: any) {
    return {
      id: user.id.toString(),
      firebaseUid: user.firebaseUid,
      name: user.name,
      phone: user.phone,
      email: user.email,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      roles: user.roles,
      memberships: (user.memberships || []).map((m: any) => ({
        tenantId: m.tenantId?.toString?.() ?? String(m.tenantId),
        role: m.role,
      })),
      status: user.status,
      phoneVerified:
        user.phoneVerified !== undefined ? Boolean(user.phoneVerified) : Boolean(user.phone),
      emailVerified:
        user.emailVerified !== undefined ? Boolean(user.emailVerified) : Boolean(user.email),
      preferredSports: user.preferredSports || [],
      preferredCity: user.preferredCity,
      area: user.area,
      dateOfBirth: user.dateOfBirth,
      gender: user.gender,
      skillLevel: user.skillLevel,
      playingPosition: user.playingPosition,
      jerseyNumber: user.jerseyNumber ?? null,
      preferredTimeSlot: user.preferredTimeSlot,
      emergencyContactName: user.emergencyContactName,
      emergencyContactPhone: user.emergencyContactPhone,
      locale: user.locale || 'en',
      whatsappConsent: user.whatsappConsent
        ? {
            granted: Boolean(user.whatsappConsent.granted),
            grantedAt: user.whatsappConsent.grantedAt,
            revokedAt: user.whatsappConsent.revokedAt,
          }
        : { granted: false },
      favoriteVenueIds: (user.favoriteVenueIds || []).map((id: any) => id.toString()),
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  async getProfile(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User profile not found',
      });
    }

    return this.serializeProfile(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    if (dto.name !== undefined && dto.name.trim().length === 0) {
      throw new BadRequestException({
        code: 'INVALID_NAME',
        message: 'Display name cannot be empty.',
      });
    }

    if (dto.dateOfBirth && dto.dateOfBirth.trim().length > 0) {
      const dob = new Date(`${dto.dateOfBirth.trim()}T00:00:00.000Z`);
      if (Number.isNaN(dob.getTime()) || dob.getTime() > Date.now()) {
        throw new BadRequestException({
          code: 'INVALID_DATE_OF_BIRTH',
          message: 'Please provide a valid date of birth in the past.',
        });
      }
    }

    if (dto.phone) {
      const currentUser = await this.userRepo.findById(userId);
      if (currentUser?.phone !== dto.phone.trim()) {
        throw new ForbiddenException({
          code: 'PHONE_CHANGE_REQUIRES_OTP',
          message: 'Phone numbers must be verified via OTP before linking to an account.',
        });
      }
    }

    if (dto.email) {
      const cleanEmail = dto.email.trim().toLowerCase();
      const currentUser = await this.userRepo.findById(userId);
      if (currentUser?.email && currentUser.email.toLowerCase() !== cleanEmail) {
        throw new ForbiddenException({
          code: 'EMAIL_CHANGE_LOCKED',
          message: 'Existing account email cannot be changed directly from profile.',
        });
      }
      const existingByEmail = await this.userRepo.findByEmail(cleanEmail);
      if (existingByEmail && existingByEmail.id.toString() !== userId) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'This email address is already linked to another account',
        });
      }
    }

    const sanitizedDto: UpdateProfileDto & { emailVerified?: boolean } = {
      ...dto,
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
      ...(dto.email !== undefined
        ? { email: dto.email.trim().toLowerCase(), emailVerified: false }
        : {}),
      ...(dto.preferredSports !== undefined
        ? {
            preferredSports: Array.from(
              new Set(dto.preferredSports.map(s => s.trim().toUpperCase()).filter(Boolean)),
            ),
          }
        : {}),
    };

    const updated = await this.userRepo.updateProfile(userId, sanitizedDto);
    if (!updated) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'User profile not found',
      });
    }

    await this.userCache.invalidate(updated.firebaseUid);

    return this.serializeProfile(updated);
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
            permissionStatus: dtoOrToken.permissionStatus,
            deviceModel: dtoOrToken.deviceModel,
            supportsRichPush: dtoOrToken.supportsRichPush,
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
      .findOne(
        {
          ownerUserId: user.id,
          status: TenantStatus.ACTIVE,
        },
        null,
        { bypassTenantGuard: true } as any,
      )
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
      .findOne(
        {
          userId: user.id,
          status: BookingStatus.CONFIRMED,
          startTime: { $gt: new Date() },
        },
        null,
        { bypassTenantGuard: true } as any,
      )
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
        bio: user.bio,
        preferredSports: user.preferredSports,
        preferredCity: user.preferredCity,
        area: user.area,
        dateOfBirth: user.dateOfBirth,
        gender: user.gender,
        skillLevel: user.skillLevel,
        playingPosition: user.playingPosition,
        jerseyNumber: user.jerseyNumber,
        preferredTimeSlot: user.preferredTimeSlot,
        emergencyContactName: user.emergencyContactName,
        emergencyContactPhone: user.emergencyContactPhone,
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

  /**
   * Lists the authenticated player's saved/favorite live venues.
   */
  async getFavoriteVenues(userId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const favIds = (user.favoriteVenueIds || []).map(id => id.toString());
    if (!this.venueModel || favIds.length === 0) {
      return { favoriteVenueIds: favIds, items: [] };
    }

    const venues = await this.venueModel
      .find(
        {
          _id: { $in: favIds.map(id => new Types.ObjectId(id)) },
          status: VenueStatus.LIVE,
          deletedAt: null,
        },
        {
          _id: 1,
          slug: 1,
          name: 1,
          photos: 1,
          address: 1,
          sports: 1,
          minPricePaise: 1,
          rating: 1,
        },
        { bypassTenantGuard: true } as any,
      )
      .lean()
      .exec();

    const venueById = new Map(venues.map(v => [v._id.toString(), v]));
    const items = favIds
      .map(id => venueById.get(id))
      .filter((v): v is NonNullable<typeof v> => Boolean(v))
      .map(v => ({
        id: v._id.toString(),
        slug: v.slug,
        name: v.name,
        coverUrl: v.photos && v.photos.length > 0 ? v.photos[0] : null,
        city: v.address?.city || '',
        address: v.address,
        sports: v.sports || [],
        minPricePaise: v.minPricePaise || 0,
        rating: {
          avg: v.rating?.avg || 0,
          count: v.rating?.count || 0,
        },
      }));

    return {
      favoriteVenueIds: favIds,
      items,
    };
  }

  /**
   * Adds a LIVE venue to the authenticated player's favorites.
   */
  async addFavoriteVenue(userId: string, venueId: string) {
    if (!Types.ObjectId.isValid(venueId)) {
      throw new BadRequestException({
        code: 'INVALID_VENUE_ID',
        message: 'Invalid venue ID',
      });
    }

    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    if (this.venueModel) {
      const venue = await this.venueModel
        .findOne(
          { _id: new Types.ObjectId(venueId), status: VenueStatus.LIVE, deletedAt: null },
          { _id: 1 },
          { bypassTenantGuard: true } as any,
        )
        .lean()
        .exec();
      if (!venue) {
        throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
      }
    }

    const currentFavs = (user.favoriteVenueIds || []).map(id => id.toString());
    if (!currentFavs.includes(venueId) && currentFavs.length >= 50) {
      throw new BadRequestException({
        code: 'FAVORITES_LIMIT_REACHED',
        message: 'You can save up to 50 favorite venues.',
      });
    }

    const favoriteVenueIds = await this.userRepo.addFavoriteVenue(userId, venueId);
    await this.userCache.invalidate(user.firebaseUid);
    return { favoriteVenueIds, favorited: true };
  }

  /**
   * Removes a venue from the authenticated player's favorites.
   */
  async removeFavoriteVenue(userId: string, venueId: string) {
    if (!Types.ObjectId.isValid(venueId)) {
      throw new BadRequestException({
        code: 'INVALID_VENUE_ID',
        message: 'Invalid venue ID',
      });
    }

    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const favoriteVenueIds = await this.userRepo.removeFavoriteVenue(userId, venueId);
    await this.userCache.invalidate(user.firebaseUid);
    return { favoriteVenueIds, favorited: false };
  }
}
