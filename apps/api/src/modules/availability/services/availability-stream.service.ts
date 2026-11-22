import { Injectable, Logger, MessageEvent, BadRequestException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { RedisService } from '../../../database/redis.service';

export interface SlotAvailabilityEvent {
  venueId: string;
  groundId: string;
  date: string; // YYYY-MM-DD
  slotId: string;
  state: 'AVAILABLE' | 'UNAVAILABLE';
}

@Injectable()
export class AvailabilityStreamService {
  private readonly logger = new Logger(AvailabilityStreamService.name);
  private readonly activeConnectionsByIp = new Map<string, number>();
  private readonly MAX_CONNECTIONS_PER_IP = 10;
  private readonly HEARTBEAT_INTERVAL_MS = 25000; // 25s
  private readonly IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 mins

  constructor(private readonly redisService: RedisService) {}

  /**
   * Broadcasts a slot transition event across all instances via Redis Pub/Sub.
   */
  async broadcastSlotTransition(event: SlotAvailabilityEvent): Promise<void> {
    const channel = `venue:availability:${event.venueId}`;
    const payload = JSON.stringify(event);

    // Bump availability cache version counter for that venue and date
    const versionKey = `public:avail:ver:${event.venueId}:${event.date}`;
    await this.redisService.incr(versionKey).catch(() => {});

    // Publish to Redis channel
    await this.redisService.publish(channel, payload);
    this.logger.debug(
      `Broadcasted slot transition on ${channel}: ${event.slotId} -> ${event.state}`,
    );
  }

  /**
   * Returns an Observable SSE stream filtered to a specific venue and date.
   */
  createStream(venueId: string, dateStr: string, clientIp = 'unknown'): Observable<MessageEvent> {
    // 1. Connection abuse check
    const currentConns = this.activeConnectionsByIp.get(clientIp) || 0;
    if (currentConns >= this.MAX_CONNECTIONS_PER_IP) {
      throw new BadRequestException({
        code: 'TOO_MANY_SSE_CONNECTIONS',
        message: `Too many active stream connections from this IP (limit: ${this.MAX_CONNECTIONS_PER_IP})`,
      });
    }

    this.activeConnectionsByIp.set(clientIp, currentConns + 1);

    return new Observable<MessageEvent>(subscriber => {
      const channel = `venue:availability:${venueId}`;
      const redisSub = this.redisService.createSubscriber();

      this.logger.debug(
        `SSE client connected for venue ${venueId} date ${dateStr} from IP ${clientIp}`,
      );

      // Subscribe to Redis Pub/Sub channel
      redisSub.subscribe(channel, message => {
        try {
          const event: SlotAvailabilityEvent = JSON.parse(message);
          // Relay only events matching the client's requested date
          if (event.date === dateStr) {
            subscriber.next({
              type: 'slot_update',
              data: {
                venueId: event.venueId,
                groundId: event.groundId,
                slotId: event.slotId,
                state: event.state,
              },
            });
          }
        } catch {
          // ignore invalid json message
        }
      });

      // 25-second heartbeat
      const heartbeatInterval = setInterval(() => {
        subscriber.next({
          type: 'heartbeat',
          data: '',
        });
      }, this.HEARTBEAT_INTERVAL_MS);

      // 15-minute idle timeout
      const idleTimeout = setTimeout(() => {
        this.logger.debug(`Closing SSE stream after 15 min idle timeout (IP: ${clientIp})`);
        subscriber.complete();
      }, this.IDLE_TIMEOUT_MS);

      // Clean up on disconnect / unsubscribe
      return () => {
        clearInterval(heartbeatInterval);
        clearTimeout(idleTimeout);
        redisSub.disconnect().catch(() => {});

        const remaining = Math.max(0, (this.activeConnectionsByIp.get(clientIp) || 1) - 1);
        if (remaining === 0) {
          this.activeConnectionsByIp.delete(clientIp);
        } else {
          this.activeConnectionsByIp.set(clientIp, remaining);
        }

        this.logger.debug(`Cleaned up SSE stream for IP ${clientIp}`);
      };
    });
  }
}
