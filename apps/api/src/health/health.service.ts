import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import Redis from 'ioredis';
import { Connection } from 'mongoose';

export interface ServiceHealth {
  status: 'up' | 'down';
  latencyMs?: number;
  message?: string;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  timestamp: string;
  uptimeSeconds: number;
  services: {
    mongodb: ServiceHealth;
    redis: ServiceHealth;
  };
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  private redisClient: Redis | null = null;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
  ) {
    const redisUrl = this.config.get<string>('REDIS_URL') || 'redis://localhost:6379';
    try {
      this.redisClient = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
    } catch (err) {
      this.logger.error('Failed to create Redis client for health checks', err);
    }
  }

  async checkHealth(): Promise<{ isHealthy: boolean; report: HealthResponse }> {
    const [mongoHealth, redisHealth] = await Promise.all([this.checkMongo(), this.checkRedis()]);

    const isHealthy = mongoHealth.status === 'up' && redisHealth.status === 'up';

    return {
      isHealthy,
      report: {
        status: isHealthy ? 'ok' : 'error',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        services: {
          mongodb: mongoHealth,
          redis: redisHealth,
        },
      },
    };
  }

  private async checkMongo(): Promise<ServiceHealth> {
    const start = Date.now();
    try {
      if (this.connection.readyState !== 1) {
        return {
          status: 'down',
          message: `Mongoose connection readyState is ${this.connection.readyState}`,
        };
      }
      if (this.connection.db) {
        await this.connection.db.admin().ping();
      }
      return {
        status: 'up',
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'MongoDB ping failed';
      return {
        status: 'down',
        message,
      };
    }
  }

  private async checkRedis(): Promise<ServiceHealth> {
    const start = Date.now();
    try {
      if (!this.redisClient) {
        return { status: 'down', message: 'Redis client not initialized' };
      }
      if (this.redisClient.status !== 'ready') {
        await this.redisClient.connect();
      }
      const pong = await this.redisClient.ping();
      if (pong !== 'PONG') {
        return { status: 'down', message: `Unexpected Redis response: ${pong}` };
      }
      return {
        status: 'up',
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Redis ping failed';
      return {
        status: 'down',
        message,
      };
    }
  }
}
