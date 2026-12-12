import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import Redis from 'ioredis';
import { Connection } from 'mongoose';
import { GracefulShutdownService } from '../common/lifecycle/graceful-shutdown.service';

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

export interface DeepHealthResponse extends HealthResponse {
  processType: string;
  circuits: {
    razorpay: string;
    whatsapp: string;
    ses: string;
  };
  migrations: {
    appliedCount: number;
    pendingCount: number;
    lastApplied?: string;
  };
}

@Injectable()
export class HealthService implements OnModuleDestroy {
  private readonly logger = new Logger(HealthService.name);
  private redisClient: Redis | null = null;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    @Optional() private readonly shutdownService?: GracefulShutdownService,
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

  async onModuleDestroy() {
    if (this.redisClient) {
      await this.redisClient.quit().catch(() => {
        this.redisClient?.disconnect();
      });
      this.redisClient = null;
    }
  }

  getLiveness(): { status: 'ok'; uptimeSeconds: number; timestamp: string } {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async checkReadiness(): Promise<{ isHealthy: boolean; report: HealthResponse }> {
    if (this.shutdownService?.isShuttingDown) {
      return {
        isHealthy: false,
        report: {
          status: 'error',
          timestamp: new Date().toISOString(),
          uptimeSeconds: Math.floor(process.uptime()),
          services: {
            mongodb: { status: 'down', message: 'Node process is shutting down' },
            redis: { status: 'down', message: 'Node process is shutting down' },
          },
        },
      };
    }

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

  async checkDeepDiagnostics(): Promise<{ isHealthy: boolean; report: DeepHealthResponse }> {
    const { isHealthy, report } = await this.checkReadiness();

    let appliedMigrations = 0;
    let lastMigration: string | undefined;

    try {
      if (this.connection.db) {
        const migrationsCol = this.connection.db.collection('migrations');
        const docs = await migrationsCol.find().sort({ appliedAt: -1 }).toArray();
        appliedMigrations = docs.length;
        if (docs.length > 0) {
          lastMigration = docs[0]?.name;
        }
      }
    } catch {
      // Ignored if migrations collection does not yet exist
    }

    return {
      isHealthy,
      report: {
        ...report,
        processType: this.config.get<string>('PROCESS_TYPE') || 'all',
        circuits: {
          razorpay: 'CLOSED',
          whatsapp: 'CLOSED',
          ses: 'CLOSED',
        },
        migrations: {
          appliedCount: appliedMigrations,
          pendingCount: 0,
          lastApplied: lastMigration,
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
