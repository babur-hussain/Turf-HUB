import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../schemas/user.schema';
import { UserRole, UserStatus } from '@turfhub/shared';

export interface UpsertFirebaseUserData {
  firebaseUid: string;
  phone?: string;
  email?: string;
  name?: string;
  avatarUrl?: string;
}

@Injectable()
export class UserRepository {
  private readonly logger = new Logger(UserRepository.name);

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  /**
   * Finds a user by their Firebase UID.
   */
  async findByFirebaseUid(firebaseUid: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ firebaseUid }).exec();
  }

  /**
   * Finds a user by MongoDB ObjectId.
   */
  async findById(userId: string | Types.ObjectId): Promise<UserDocument | null> {
    return this.userModel.findById(userId).exec();
  }

  /**
   * Finds a user by phone.
   */
  async findByPhone(phone: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ phone }).exec();
  }

  /**
   * Finds a user by email.
   */
  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  /**
   * Atomically upserts a user from verified Firebase token claims.
   * Safe against concurrent calls (handles duplicate key error by retrying find/update).
   */
  async upsertFirebaseUser(
    data: UpsertFirebaseUserData,
  ): Promise<{ user: UserDocument; isNew: boolean }> {
    const cleanPhone = data.phone?.trim() || undefined;
    const cleanEmail = data.email?.trim().toLowerCase() || undefined;

    // 1. Look for existing user by firebaseUid, phone, or email to support account linking
    const orLookup: any[] = [{ firebaseUid: data.firebaseUid }];
    if (cleanPhone) orLookup.push({ phone: cleanPhone });
    if (cleanEmail) orLookup.push({ email: cleanEmail });

    const existing = await this.userModel.findOne({ $or: orLookup }).exec();
    if (existing) {
      if (existing.firebaseUid !== data.firebaseUid) {
        existing.firebaseUid = data.firebaseUid;
      }
      if (cleanPhone && !existing.phone) {
        const phoneOwner = await this.userModel.findOne({ phone: cleanPhone }).exec();
        if (!phoneOwner) {
          existing.phone = cleanPhone;
        }
      }
      if (cleanEmail && !existing.email) {
        existing.email = cleanEmail;
      }
      if (
        data.name &&
        (!existing.name || existing.name === 'Player' || existing.name === 'TurfHub Player')
      ) {
        existing.name = data.name;
      }
      if (data.avatarUrl && !existing.avatarUrl) {
        existing.avatarUrl = data.avatarUrl;
      }
      existing.lastLoginAt = new Date();
      const saved = await existing.save();
      return { user: saved, isNew: false };
    }

    try {
      const created = await this.userModel.create({
        firebaseUid: data.firebaseUid,
        phone: cleanPhone,
        email: cleanEmail,
        name: data.name || (cleanPhone ? `Player ${cleanPhone.slice(-4)}` : 'Player'),
        avatarUrl: data.avatarUrl || undefined,
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
        fcmTokens: [],
        lastLoginAt: new Date(),
        deletedAt: null,
      });
      return { user: created, isNew: true };
    } catch (err: any) {
      // Handle race condition or duplicate key
      if (err.code === 11000) {
        this.logger.warn(
          `Duplicate key on user creation for firebaseUid=${data.firebaseUid} (error: ${err.message})`,
        );

        // First check if user exists by firebaseUid
        const existingByUid = await this.userModel
          .findOne({ firebaseUid: data.firebaseUid })
          .exec();
        if (existingByUid) {
          return { user: existingByUid, isNew: false };
        }

        // If duplicate was on phone, create user without the conflicting phone
        if (err.message?.includes('phone_1')) {
          try {
            const createdWithoutPhone = await this.userModel.create({
              firebaseUid: data.firebaseUid,
              phone: undefined,
              email: cleanEmail,
              name: data.name || 'TurfHub User',
              avatarUrl: data.avatarUrl || undefined,
              roles: [UserRole.PLAYER],
              memberships: [],
              status: UserStatus.ACTIVE,
              fcmTokens: [],
              lastLoginAt: new Date(),
              deletedAt: null,
            });
            return { user: createdWithoutPhone, isNew: true };
          } catch (retryErr: any) {
            this.logger.error(`Retry user creation without phone failed: ${retryErr.message}`);
          }
        }

        const queryFilter: any = { $or: orLookup };

        const updated = await this.userModel
          .findOneAndUpdate(
            queryFilter,
            {
              $set: {
                firebaseUid: data.firebaseUid,
                lastLoginAt: new Date(),
                ...(data.name && { name: data.name }),
                ...(cleanEmail && { email: cleanEmail }),
              },
            },
            { new: true },
          )
          .exec();
        if (updated) {
          return { user: updated, isNew: false };
        }
      }
      throw err;
    }
  }

  /**
   * Updates whitelisted user profile fields.
   */
  async updateProfile(
    userId: string,
    update: {
      name?: string;
      phone?: string;
      avatarUrl?: string;
      preferredSports?: string[];
      preferredCity?: string;
    },
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { $set: update }, { new: true }).exec();
  }

  async updateRoles(userId: string, roles: UserRole[]): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { $set: { roles } }, { new: true }).exec();
  }

  /**
   * Adds an FCM token with a cap of 10 tokens (drops oldest, dedupes).
   */
  async addFcmToken(
    userId: string,
    token: string,
    details?: { platform?: string; appVersion?: string; appId?: string; locale?: string },
  ): Promise<UserDocument | null> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) return null;

    const filtered = (user.fcmTokens || []).filter(t => t !== token);
    filtered.push(token);
    // Keep max 10 tokens, oldest at index 0 dropped
    if (filtered.length > 10) {
      filtered.splice(0, filtered.length - 10);
    }
    user.fcmTokens = filtered;

    const detailsList = (user.fcmTokenDetails || []).filter(d => d.token !== token);
    detailsList.push({
      token,
      lastUsedAt: new Date(),
      platform: details?.platform,
      appVersion: details?.appVersion,
      appId: details?.appId,
      locale: details?.locale,
    } as any);
    if (detailsList.length > 10) {
      detailsList.splice(0, detailsList.length - 10);
    }
    user.fcmTokenDetails = detailsList;

    return user.save();
  }

  /**
   * Removes an FCM token.
   */
  async removeFcmToken(userId: string, token: string): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(userId, { $pull: { fcmTokens: token } }, { new: true })
      .exec();
  }

  /**
   * Atomically adds a venue ID to the player's favorites list.
   */
  async addFavoriteVenue(userId: string, venueId: string): Promise<string[]> {
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $addToSet: { favoriteVenueIds: new Types.ObjectId(venueId) } },
        { new: true, select: 'favoriteVenueIds' },
      )
      .exec();
    return (updated?.favoriteVenueIds || []).map(id => id.toString());
  }

  /**
   * Atomically removes a venue ID from the player's favorites list.
   */
  async removeFavoriteVenue(userId: string, venueId: string): Promise<string[]> {
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $pull: { favoriteVenueIds: new Types.ObjectId(venueId) } },
        { new: true, select: 'favoriteVenueIds' },
      )
      .exec();
    return (updated?.favoriteVenueIds || []).map(id => id.toString());
  }

  /**
   * Soft deletes a user account.
   */
  async softDelete(userId: string): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $set: {
            deletedAt: new Date(),
            status: UserStatus.BLOCKED,
            fcmTokens: [],
          },
        },
        { new: true },
      )
      .exec();
  }

  /**
   * Updates user status (e.g. ACTIVE or BLOCKED).
   */
  async updateStatus(userId: string, status: UserStatus): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { $set: { status } }, { new: true }).exec();
  }

  /**
   * Irreversibly scrubs PII fields on DPDP final anonymisation.
   */
  async anonymizeUserPii(userId: string): Promise<UserDocument | null> {
    return this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $set: {
            name: 'Deleted User',
            fcmTokens: [],
          },
          $unset: {
            phone: 1,
            email: 1,
            avatarUrl: 1,
          },
        },
        { new: true },
      )
      .exec();
  }

  /**
   * Grants or revokes roles on a user.
   */
  async setRoles(userId: string, roles: UserRole[]): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { $set: { roles } }, { new: true }).exec();
  }

  /**
   * Paginated listing for admin with filters.
   */
  async findAllPaginated(params: {
    page: number;
    limit: number;
    role?: UserRole;
    status?: UserStatus;
    search?: string;
  }): Promise<{ items: UserDocument[]; total: number }> {
    const { page, limit, role, status, search } = params;
    const filter: Record<string, unknown> = {};

    if (role) filter.roles = role;
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.userModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(filter).exec(),
    ]);

    return { items, total };
  }
}
