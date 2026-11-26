import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  BeforeApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SseSubscriber {
  id: string;
  close(retryMs?: number): void;
}

@Injectable()
export class GracefulShutdownService
  implements BeforeApplicationShutdown, OnApplicationShutdown
{
  private readonly logger = new Logger(GracefulShutdownService.name);
  private _isShuttingDown = false;
  private readonly sseSubscribers = new Map<string, SseSubscriber>();
  private readonly bullMqWorkers: { pause: () => Promise<void>; close: () => Promise<void> }[] = [];

  constructor(private readonly config: ConfigService) {}

  get isShuttingDown(): boolean {
    return this._isShuttingDown;
  }

  registerSseSubscriber(subscriber: SseSubscriber): () => void {
    this.sseSubscribers.set(subscriber.id, subscriber);
    return () => this.sseSubscribers.delete(subscriber.id);
  }

  registerBullMqWorker(worker: { pause: () => Promise<void>; close: () => Promise<void> }): void {
    this.bullMqWorkers.push(worker);
  }

  /**
   * Called immediately on SIGTERM/SIGINT before closing listeners.
   */
  async beforeApplicationShutdown(signal?: string): Promise<void> {
    this._isShuttingDown = true;
    const graceSeconds = this.config.get<number>('SHUTDOWN_GRACE_SECONDS') || 30;
    this.logger.warn(
      `Received ${signal || 'shutdown signal'}. Initiating graceful shutdown (grace period: ${graceSeconds}s)...`,
    );

    // 1. Drain SSE connections with retry reconnect hints
    this.closeSseConnections(3000);

    // 2. Pause BullMQ workers so no new jobs are picked up
    await this.pauseBullMqWorkers();
  }

  /**
   * Called when the application closes all resources.
   */
  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(`Application shutdown completed cleanly for signal: ${signal || 'N/A'}`);
  }

  private closeSseConnections(retryMs = 3000): void {
    const total = this.sseSubscribers.size;
    if (total > 0) {
      this.logger.log(`Closing ${total} active SSE streams with ${retryMs}ms retry hint...`);
      for (const subscriber of this.sseSubscribers.values()) {
        try {
          subscriber.close(retryMs);
        } catch {
          // Ignore close errors
        }
      }
      this.sseSubscribers.clear();
    }
  }

  private async pauseBullMqWorkers(): Promise<void> {
    if (this.bullMqWorkers.length > 0) {
      this.logger.log(`Pausing and draining ${this.bullMqWorkers.length} BullMQ worker(s)...`);
      await Promise.allSettled(
        this.bullMqWorkers.map(async (worker) => {
          await worker.pause();
          await worker.close();
        }),
      );
    }
  }
}
