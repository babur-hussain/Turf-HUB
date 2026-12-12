import { Injectable, Logger, MessageEvent, ServiceUnavailableException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Observable } from 'rxjs';
import { RedisService } from '../../../database/redis.service';

export interface AdminBroadcastEvent {
  type: string;
  data: Record<string, any>;
  timestamp: string;
}

@Injectable()
export class AdminSseService {
  private readonly logger = new Logger(AdminSseService.name);
  private readonly CHANNEL = 'admin:events';
  private readonly HEARTBEAT_INTERVAL_MS = 20000; // 20s
  private readonly MAX_SSE_CLIENTS = 200;
  private activeClients = 0;

  constructor(private readonly redisService: RedisService) {}

  /**
   * Broadcast an administrative event across instances via Redis Pub/Sub.
   */
  async broadcast(type: string, data: Record<string, any>): Promise<void> {
    const payload: AdminBroadcastEvent = {
      type,
      data,
      timestamp: new Date().toISOString(),
    };
    try {
      await this.redisService.publish(this.CHANNEL, JSON.stringify(payload));
      this.logger.debug(`Broadcasted admin event [${type}] to Redis pub/sub`);
    } catch (err) {
      this.logger.warn(`Failed to broadcast admin event [${type}]: ${(err as Error).message}`);
    }
  }

  // --- Domain Event Listeners ---

  @OnEvent('booking.created')
  handleBookingCreated(event: any) {
    this.broadcast('booking.created', {
      bookingId: event.bookingId,
      bookingCode: event.bookingCode,
      tenantId: event.tenantId,
      totalPaise: event.totalPaise,
    });
  }

  @OnEvent('booking.confirmed')
  handleBookingConfirmed(event: any) {
    this.broadcast('booking.confirmed', {
      bookingId: event.bookingId,
      bookingCode: event.bookingCode,
      tenantId: event.tenantId,
      totalPaise: event.totalPaise,
    });
  }

  @OnEvent('booking.cancelled')
  handleBookingCancelled(event: any) {
    this.broadcast('booking.cancelled', {
      bookingId: event.bookingId,
      bookingCode: event.bookingCode,
      tenantId: event.tenantId,
      refundPaise: event.refundPaise,
    });
  }

  @OnEvent('booking.completed')
  handleBookingCompleted(event: any) {
    this.broadcast('booking.completed', {
      bookingId: event.bookingId,
      bookingCode: event.bookingCode,
      tenantId: event.tenantId,
    });
  }

  @OnEvent('tenant.registered')
  handleTenantRegistered(event: any) {
    this.broadcast('tenant.registered', {
      tenantId: event.tenantId,
      businessName: event.businessName,
    });
  }

  @OnEvent('tenant.kycSubmitted')
  handleTenantKycSubmitted(event: any) {
    this.broadcast('tenant.kycSubmitted', {
      tenantId: event.tenantId,
      linkedAccountId: event.linkedAccountId,
    });
  }

  @OnEvent('tenant.approved')
  handleTenantApproved(event: any) {
    this.broadcast('tenant.approved', {
      tenantId: event.tenantId,
      adminId: event.adminId,
    });
  }

  @OnEvent('tenant.rejected')
  handleTenantRejected(event: any) {
    this.broadcast('tenant.rejected', {
      tenantId: event.tenantId,
      reason: event.reason,
    });
  }

  @OnEvent('tenant.suspended')
  handleTenantSuspended(event: any) {
    this.broadcast('tenant.suspended', {
      tenantId: event.tenantId,
      reason: event.reason,
    });
  }

  @OnEvent('venue.approved')
  handleVenueApproved(event: any) {
    this.broadcast('venue.approved', {
      venueId: event.venueId,
      tenantId: event.tenantId,
    });
  }

  @OnEvent('venue.rejected')
  handleVenueRejected(event: any) {
    this.broadcast('venue.rejected', {
      venueId: event.venueId,
      tenantId: event.tenantId,
      reason: event.reason,
    });
  }

  @OnEvent('venue.paused')
  handleVenuePaused(event: any) {
    this.broadcast('venue.paused', {
      venueId: event.venueId,
      tenantId: event.tenantId,
    });
  }

  @OnEvent('payout.released')
  handlePayoutReleased(event: any) {
    this.broadcast('payout.released', {
      tenantId: event.tenantId,
      bookingCode: event.bookingCode,
      amountPaise: event.amountPaise,
    });
  }

  @OnEvent('payout.failed')
  handlePayoutFailed(event: any) {
    this.broadcast('payout.failed', {
      tenantId: event.tenantId,
      bookingCode: event.bookingCode,
      amountPaise: event.amountPaise,
      reason: event.reason,
    });
  }

  @OnEvent('approval.created')
  handleApprovalCreated(event: any) {
    this.broadcast('approval.created', event);
  }

  @OnEvent('approval.decided')
  handleApprovalDecided(event: any) {
    this.broadcast('approval.decided', event);
  }

  /**
   * Creates an SSE stream subscribing to admin events.
   */
  createStream(clientIp = 'unknown'): Observable<MessageEvent> {
    if (this.activeClients >= this.MAX_SSE_CLIENTS) {
      throw new ServiceUnavailableException('Admin live event stream client limit reached.');
    }

    return new Observable<MessageEvent>(subscriber => {
      this.activeClients += 1;
      this.logger.debug(`Admin SSE client connected from ${clientIp} (${this.activeClients} active)`);

      const redisSub = this.redisService.createSubscriber();

      redisSub
        .subscribe(this.CHANNEL, message => {
          try {
            const parsed = JSON.parse(message);
            subscriber.next({
              type: parsed.type || 'message',
              data: parsed,
            });
          } catch {
            // ignore invalid json
          }
        })
        .catch(err => {
          this.logger.warn(`Admin SSE subscribe failed: ${(err as Error).message}`);
        });

      // Send initial connection ACK
      subscriber.next({
        type: 'connected',
        data: { message: 'Connected to TurfHub Admin Realtime Event Stream', timestamp: new Date().toISOString() },
      });

      // Heartbeat every 20 seconds
      const heartbeatTimer = setInterval(() => {
        subscriber.next({
          type: 'heartbeat',
          data: { timestamp: new Date().toISOString() },
        });
      }, this.HEARTBEAT_INTERVAL_MS);

      return () => {
        clearInterval(heartbeatTimer);
        this.activeClients = Math.max(0, this.activeClients - 1);
        redisSub.unsubscribe(this.CHANNEL).catch(() => {});
        redisSub.disconnect().catch(() => {});
        this.logger.debug(`Admin SSE client disconnected from ${clientIp}`);
      };
    });
  }
}
