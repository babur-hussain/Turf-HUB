import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memoryCache = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379';
    try {
      this.client = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });

      this.client.on('error', err => {
        this.logger.debug(`Redis error (using fallback): ${err.message}`);
      });
    } catch {
      this.logger.warn('Redis unavailable, using in-memory store');
    }
  }

  getClient(): Redis | null {
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    if (this.client) {
      try {
        if (this.client.status !== 'ready' && this.client.status !== 'connecting') {
          await this.client.connect().catch(() => {});
        }
        return await this.client.get(key);
      } catch {
        // Fall back to memory
      }
    }

    const item = this.memoryCache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.memoryCache.delete(key);
      return null;
    }
    return item.value;
  }

  async set(key: string, value: string, ttlSeconds = 60): Promise<void> {
    if (this.client) {
      try {
        if (this.client.status !== 'ready' && this.client.status !== 'connecting') {
          await this.client.connect().catch(() => {});
        }
        await this.client.set(key, value, 'EX', ttlSeconds);
        return;
      } catch {
        // Fall back to memory
      }
    }

    this.memoryCache.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    if (this.client) {
      try {
        await this.client.del(key);
      } catch {
        // Fall back to memory
      }
    }
    this.memoryCache.delete(key);
  }

  async incr(key: string): Promise<number> {
    if (this.client) {
      try {
        return await this.client.incr(key);
      } catch {
        // Fall back to memory
      }
    }
    const val = parseInt(this.memoryCache.get(key)?.value || '0', 10) + 1;
    this.memoryCache.set(key, { value: String(val), expiresAt: Date.now() + 86400000 });
    return val;
  }

  async onModuleDestroy() {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        // ignore
      }
    }
  }
}
