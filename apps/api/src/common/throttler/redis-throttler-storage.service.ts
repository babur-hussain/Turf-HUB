import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';

export interface ThrottlerStorageRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

@Injectable()
export class RedisThrottlerStorageService implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorageService.name);
  private redis: Redis | null = null;
  private isRedisConnected = false;

  // In-memory fallback map if Redis is temporarily unreachable (bounded to prevent OOM DoS)
  private readonly MAX_MEMORY_KEYS = 25000;
  private memoryFallback = new Map<
    string,
    { totalHits: number; expiresAt: number; blockExpiresAt: number; isBlocked: boolean }
  >();

  private pruneMemoryFallback(now: number): void {
    if (this.memoryFallback.size < 5000) return;
    for (const [k, v] of this.memoryFallback.entries()) {
      if (v.expiresAt <= now && (!v.isBlocked || v.blockExpiresAt <= now)) {
        this.memoryFallback.delete(k);
      }
    }
    while (this.memoryFallback.size >= this.MAX_MEMORY_KEYS) {
      const oldestKey = this.memoryFallback.keys().next().value;
      if (!oldestKey) break;
      this.memoryFallback.delete(oldestKey);
    }
  }

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379';
    try {
      this.redis = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: times => (times > 3 ? null : Math.min(times * 1000, 3000)),
      });

      this.redis.on('connect', () => {
        this.isRedisConnected = true;
        this.logger.log('Connected to Redis throttler storage');
      });

      this.redis.on('error', err => {
        if (this.isRedisConnected) {
          this.logger.warn(
            `Redis throttler storage connection degraded: ${err.message}. Using in-memory fallback.`,
          );
        }
        this.isRedisConnected = false;
      });

      this.redis.connect().catch(err => {
        this.isRedisConnected = false;
        this.logger.warn(
          `Initial Redis throttler connect failed (${err.message}). Using in-memory rate limiting fallback.`,
        );
      });
    } catch (err: unknown) {
      this.logger.error('Failed to instantiate Redis client for rate limiting', err);
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const prefixedKey = `throttle:${throttlerName}:${key}`;

    if (this.isRedisConnected && this.redis) {
      try {
        const now = Date.now();
        // Redis Lua Script for atomic sliding rate limit + block window
        const luaScript = `
          local key = KEYS[1]
          local blockKey = KEYS[2]
          local ttlMs = tonumber(ARGV[1])
          local limit = tonumber(ARGV[2])
          local blockDurationMs = tonumber(ARGV[3])
          local now = tonumber(ARGV[4])

          local isBlocked = redis.call('GET', blockKey)
          if isBlocked then
            local blockTtl = redis.call('PTTL', blockKey)
            return { tonumber(isBlocked), 0, 1, math.max(0, blockTtl) }
          end

          local current = redis.call('INCR', key)
          if current == 1 then
            redis.call('PEXPIRE', key, ttlMs)
          end
          local pttl = redis.call('PTTL', key)

          if current > limit then
            if blockDurationMs > 0 then
              redis.call('SET', blockKey, current, 'PX', blockDurationMs)
              return { current, math.max(0, pttl), 1, blockDurationMs }
            else
              return { current, math.max(0, pttl), 1, math.max(0, pttl) }
            end
          end

          return { current, math.max(0, pttl), 0, 0 }
        `;

        const blockKey = `throttle:block:${throttlerName}:${key}`;
        const result = (await this.redis.eval(
          luaScript,
          2,
          prefixedKey,
          blockKey,
          ttl,
          limit,
          blockDuration,
          now,
        )) as [number, number, number, number];

        const [totalHits, timeToExpire, blockedFlag, timeToBlockExpire] = result;

        return {
          totalHits,
          timeToExpire: Math.ceil(timeToExpire / 1000),
          isBlocked: blockedFlag === 1,
          timeToBlockExpire: Math.ceil(timeToBlockExpire / 1000),
        };
      } catch (err) {
        this.logger.warn(
          `Redis throttler increment failed, falling back to memory: ${(err as Error).message}`,
        );
      }
    }

    // In-memory fallback
    const now = Date.now();
    this.pruneMemoryFallback(now);
    let entry = this.memoryFallback.get(prefixedKey);

    if (!entry || entry.expiresAt <= now) {
      entry = {
        totalHits: 0,
        expiresAt: now + ttl,
        blockExpiresAt: 0,
        isBlocked: false,
      };
    }

    if (entry.isBlocked && entry.blockExpiresAt > now) {
      return {
        totalHits: entry.totalHits,
        timeToExpire: Math.max(0, Math.ceil((entry.expiresAt - now) / 1000)),
        isBlocked: true,
        timeToBlockExpire: Math.max(0, Math.ceil((entry.blockExpiresAt - now) / 1000)),
      };
    }

    entry.totalHits += 1;
    if (entry.totalHits > limit) {
      entry.isBlocked = true;
      entry.blockExpiresAt = now + (blockDuration > 0 ? blockDuration : ttl);
    }
    this.memoryFallback.set(prefixedKey, entry);

    return {
      totalHits: entry.totalHits,
      timeToExpire: Math.max(0, Math.ceil((entry.expiresAt - now) / 1000)),
      isBlocked: entry.isBlocked,
      timeToBlockExpire: entry.isBlocked
        ? Math.max(0, Math.ceil((entry.blockExpiresAt - now) / 1000))
        : 0,
    };
  }
}
