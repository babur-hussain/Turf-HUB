import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter } from 'events';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly memoryCache = new Map<string, { value: string; expiresAt: number }>();
  private readonly localBus = new EventEmitter();
  private readonly redisUrl: string;

  constructor(@Optional() private readonly config?: ConfigService) {
    this.localBus.setMaxListeners(100);
    this.redisUrl =
      this.config?.get<string>('REDIS_URL') || process.env.REDIS_URL || 'redis://localhost:6379';
    try {
      this.client = new Redis(this.redisUrl, {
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

  async publish(channel: string, message: string): Promise<void> {
    if (this.client) {
      try {
        if (this.client.status !== 'ready' && this.client.status !== 'connecting') {
          await this.client.connect().catch(() => {});
        }
        await this.client.publish(channel, message);
        return;
      } catch {
        // Fallback to localBus
      }
    }
    this.localBus.emit(channel, message);
  }

  createSubscriber(): {
    subscribe: (channel: string, callback: (msg: string) => void) => Promise<void>;
    unsubscribe: (channel: string) => Promise<void>;
    disconnect: () => Promise<void>;
  } {
    let subRedis: Redis | null = null;
    if (this.client) {
      try {
        subRedis = new Redis(this.redisUrl, {
          lazyConnect: true,
          connectTimeout: 2000,
          maxRetriesPerRequest: 1,
          retryStrategy: () => null,
        });
        subRedis.on('error', () => {});
      } catch {
        subRedis = null;
      }
    }

    const listeners = new Map<string, (channel: string, message: string) => void>();
    const localListeners = new Map<string, (message: string) => void>();

    return {
      subscribe: async (channel: string, callback: (msg: string) => void) => {
        let subscribedToRedis = false;
        if (subRedis) {
          try {
            if (subRedis.status !== 'ready' && subRedis.status !== 'connecting') {
              await subRedis.connect().catch(() => {});
            }
            await subRedis.subscribe(channel);
            const handler = (ch: string, message: string) => {
              if (ch === channel) callback(message);
            };
            listeners.set(channel, handler);
            subRedis.on('message', handler);
            subscribedToRedis = true;
          } catch {
            // fallback to localBus
          }
        }
        if (!subscribedToRedis) {
          const localHandler = (message: string) => callback(message);
          localListeners.set(channel, localHandler);
          this.localBus.on(channel, localHandler);
        }
      },
      unsubscribe: async (channel: string) => {
        if (subRedis) {
          try {
            await subRedis.unsubscribe(channel);
            const handler = listeners.get(channel);
            if (handler) {
              subRedis.removeListener('message', handler);
              listeners.delete(channel);
            }
          } catch {
            // ignore
          }
        }
        const localHandler = localListeners.get(channel);
        if (localHandler) {
          this.localBus.removeListener(channel, localHandler);
          localListeners.delete(channel);
        }
      },
      disconnect: async () => {
        if (subRedis) {
          try {
            await subRedis.quit();
          } catch {
            // ignore
          }
        }
        for (const [channel, handler] of localListeners.entries()) {
          this.localBus.removeListener(channel, handler);
        }
      },
    };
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
