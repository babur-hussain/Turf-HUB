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
    const existing = await this.userModel.findOne({ firebaseUid: data.firebaseUid }).exec();
    if (existing) {
      existing.lastLoginAt = new Date();
      if (data.phone && !existing.phone) existing.phone = data.phone;
      if (data.email && !existing.email) existing.email = data.email.toLowerCase();
      if (data.name && (!existing.name || existing.name === 'Player')) existing.name = data.name;
      if (data.avatarUrl && !existing.avatarUrl) existing.avatarUrl = data.avatarUrl;
      const saved = await existing.save();
      return { user: saved, isNew: false };
    }

    try {
      const created = await this.userModel.create({
        firebaseUid: data.firebaseUid,
        phone: data.phone,
        email: data.email?.toLowerCase(),
        name: data.name || (data.phone ? `Player ${data.phone.slice(-4)}` : 'Player'),
        avatarUrl: data.avatarUrl,
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
        fcmTokens: [],
        lastLoginAt: new Date(),
        deletedAt: null,
      });
      return { user: created, isNew: true };
    } catch (err: any) {
      // Handle race condition where another concurrent request just inserted
      if (err.code === 11000) {
        this.logger.debug(
          `Concurrent user creation detected for firebaseUid=${data.firebaseUid}, fetching existing`,
        );
        const queryFilter: any = { firebaseUid: data.firebaseUid };
        if (data.phone) {
          queryFilter.$or = [{ firebaseUid: data.firebaseUid }, { phone: data.phone }];
          delete queryFilter.firebaseUid;
        }

        const updated = await this.userModel
          .findOneAndUpdate(queryFilter, { $set: { lastLoginAt: new Date() } }, { new: true })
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
      avatarUrl?: string;
      preferredSports?: string[];
      preferredCity?: string;
    },
  ): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { $set: update }, { new: true }).exec();
  }

  /**
   * Adds an FCM token with a cap of 10 tokens (drops oldest, dedupes).
   */
  async addFcmToken(userId: string, token: string): Promise<UserDocument | null> {
    const user = await this.userModel.findById(userId).exec();
    if (!user) return null;

    const filtered = (user.fcmTokens || []).filter(t => t !== token);
    filtered.push(token);
    // Keep max 10 tokens, oldest at index 0 dropped
    if (filtered.length > 10) {
      filtered.splice(0, filtered.length - 10);
    }

    user.fcmTokens = filtered;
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
