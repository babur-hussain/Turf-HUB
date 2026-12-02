import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { UserRole, UserStatus, TenantRole } from '@turfhub/shared';

export interface CachedMembership {
  tenantId: string;
  role: TenantRole;
  venueIds?: string[];
}

export interface CachedUser {
  userId: string;
  firebaseUid: string;
  phone?: string;
  email?: string;
  name: string;
  avatarUrl?: string;
  roles: UserRole[];
  memberships: CachedMembership[];
  status: UserStatus;
  deletedAt?: string | null;
  phoneVerified: boolean;
}

@Injectable()
export class UserCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(UserCacheService.name);
  private redisClient: Redis | null = null;
  private readonly memoryCache = new Map<string, { data: CachedUser; expiresAt: number }>();
  private readonly CACHE_TTL_SECONDS = 60;

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379';
    try {
      this.redisClient = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });

      this.redisClient.on('error', err => {
        this.logger.debug(`Redis cache error (falling back to memory): ${err.message}`);
      });
    } catch {
      this.logger.warn('Redis unavailable for user cache, using memory fallback');
    }
  }

  async onModuleDestroy() {
    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch {
        // ignore disconnect errors on shutdown
      }
    }
  }

  private getKey(firebaseUid: string): string {
    return `user:fb:${firebaseUid}`;
  }

  private getUidByUserIdKey(userId: string): string {
    return `user:id_to_fb:${userId}`;
  }

  async get(firebaseUid: string): Promise<CachedUser | null> {
    const key = this.getKey(firebaseUid);

    // Try Redis first
    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const raw = await this.redisClient.get(key);
        if (raw) {
          return JSON.parse(raw) as CachedUser;
        }
      } catch (err) {
        this.logger.debug(`Failed reading from Redis cache: ${(err as Error).message}`);
      }
    }

    // Memory cache fallback
    const memEntry = this.memoryCache.get(key);
    if (memEntry) {
      if (Date.now() < memEntry.expiresAt) {
        return memEntry.data;
      }
      this.memoryCache.delete(key);
    }

    return null;
  }

  async set(firebaseUid: string, user: CachedUser): Promise<void> {
    const key = this.getKey(firebaseUid);
    const userIdKey = this.getUidByUserIdKey(user.userId);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const serialized = JSON.stringify(user);
        await this.redisClient
          .multi()
          .setex(key, this.CACHE_TTL_SECONDS, serialized)
          .setex(userIdKey, this.CACHE_TTL_SECONDS, firebaseUid)
          .exec();
        return;
      } catch (err) {
        this.logger.debug(`Failed writing to Redis cache: ${(err as Error).message}`);
      }
    }

    // Memory cache fallback
    const expiresAt = Date.now() + this.CACHE_TTL_SECONDS * 1000;
    this.memoryCache.set(key, { data: user, expiresAt });
    this.memoryCache.set(userIdKey, { data: user, expiresAt });
  }

  async invalidate(firebaseUid: string): Promise<void> {
    const key = this.getKey(firebaseUid);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.del(key);
      } catch (err) {
        this.logger.debug(
          `Failed invalidating Redis cache for key ${key}: ${(err as Error).message}`,
        );
      }
    }

    this.memoryCache.delete(key);
  }

  async invalidateById(userId: string): Promise<void> {
    const userIdKey = this.getUidByUserIdKey(userId);
    let firebaseUid: string | null = null;

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        firebaseUid = await this.redisClient.get(userIdKey);
        await this.redisClient.del(userIdKey);
      } catch {
        // ignore
      }
    } else {
      const entry = this.memoryCache.get(userIdKey);
      if (entry) {
        firebaseUid = entry.data.firebaseUid;
        this.memoryCache.delete(userIdKey);
      }
    }

    if (firebaseUid) {
      await this.invalidate(firebaseUid);
    }
  }
}
