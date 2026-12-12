import {
  Injectable,
  Logger,
  MessageEvent,
  ServiceUnavailableException,
  BadRequestException,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable } from 'rxjs';
import { EventEmitter } from 'events';
import { RedisService } from '../../../database/redis.service';
import { MetricsService } from '../../metrics/metrics.service';
import { MatchHighlight, ScoreboardProjection } from '@turfhub/scoring-engine';

export interface ScoringStreamPayload {
  kind: 'SCOREBOARD_UPDATE' | 'LEASE_TAKEOVER';
  matchId: string;
  seq: number;
  type: string;
  recordedAt: string;
  scoreboard?: ScoreboardProjection;
  highlights?: MatchHighlight[];
  previousHolderUserId?: string;
  newHolderUserId?: string;
  reason?: string;
}

@Injectable()
export class ScoringStreamService implements OnModuleDestroy {
  private readonly logger = new Logger(ScoringStreamService.name);
  private readonly localChannelSubscribers = new Map<
    string,
    Set<(payload: ScoringStreamPayload) => void>
  >();
  private readonly redisChannelSubs = new Map<
    string,
    ReturnType<RedisService['createSubscriber']>
  >();
  private readonly activeConnectionsByIp = new Map<string, number>();
  private readonly activeConnectionsByMatch = new Map<string, number>();
  private totalActiveConnections = 0;

  private readonly maxConnectionsPerInstance: number;
  private readonly maxConnectionsPerIp: number;
  private readonly HEARTBEAT_INTERVAL_MS = 25_000;
  private readonly IDLE_TIMEOUT_MS = 30 * 60 * 1000;

  // Exposed for direct fan-out assertions
  private readonly internalBus = new EventEmitter();

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
    @Optional() private readonly metricsService?: MetricsService,
  ) {
    this.internalBus.setMaxListeners(5000);
    this.maxConnectionsPerInstance =
      Number(this.configService.get('SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE')) || 2500;
    this.maxConnectionsPerIp =
      Number(this.configService.get('SCORING_SSE_MAX_CONNECTIONS_PER_IP')) || 20;
  }

  getActiveConnectionCount(): number {
    return this.totalActiveConnections;
  }

  private getChannelName(matchId: string): string {
    return `match:events:${matchId}`;
  }

  /**
   * Publishes an event update across all instances via Redis pub/sub.
   */
  async publishUpdate(payload: ScoringStreamPayload): Promise<void> {
    const channel = this.getChannelName(payload.matchId);
    const serialized = JSON.stringify(payload);
    await this.redisService.publish(channel, serialized);
  }

  private async ensureChannelSubscribed(matchId: string): Promise<void> {
    if (this.redisChannelSubs.has(matchId)) return;
    const channel = this.getChannelName(matchId);
    const sub = this.redisService.createSubscriber();
    // Register synchronously before awaiting subscribe so concurrent SSE viewers share 1 Redis sub
    this.redisChannelSubs.set(matchId, sub);

    try {
      await sub.subscribe(channel, raw => {
        try {
          const parsed = JSON.parse(raw) as ScoringStreamPayload;
          const listeners = this.localChannelSubscribers.get(matchId);
          if (!listeners || listeners.size === 0) return;

          // Observe append -> relay lag
          if (parsed.recordedAt && this.metricsService) {
            const lagSec = Math.max(0, (Date.now() - Date.parse(parsed.recordedAt)) / 1000);
            this.metricsService.scoringEventDeliveryLagSeconds.observe(lagSec);
          }

          for (const fn of listeners) {
            fn(parsed);
          }
        } catch {
          // Ignore malformed message
        }
      });
    } catch (err) {
      if (this.redisChannelSubs.get(matchId) === sub) {
        this.redisChannelSubs.delete(matchId);
      }
      await sub.disconnect().catch(() => {});
      throw err;
    }
  }

  private async maybeTeardownChannelSubscription(matchId: string): Promise<void> {
    const listeners = this.localChannelSubscribers.get(matchId);
    if (listeners && listeners.size > 0) return;
    this.localChannelSubscribers.delete(matchId);

    const sub = this.redisChannelSubs.get(matchId);
    if (sub) {
      this.redisChannelSubs.delete(matchId);
      await sub.unsubscribe(this.getChannelName(matchId)).catch(() => {});
      await sub.disconnect().catch(() => {});
    }
  }

  /**
   * Creates a stateless SSE stream (multiplexed per match on a single Redis pub/sub subscriber,
   * so 2,000+ concurrent match viewers share 1 Redis subscription per API instance!).
   */
  createStream(params: {
    matchId: string;
    initialScoreboard: ScoreboardProjection;
    missedEvents?: Array<{ seq: number; type: string; recordedAt: string }>;
    clientIp?: string;
    lastEventId?: number;
  }): Observable<MessageEvent> {
    const ip = params.clientIp || 'unknown';

    if (this.totalActiveConnections >= this.maxConnectionsPerInstance) {
      throw new ServiceUnavailableException({
        code: 'SSE_INSTANCE_CAPACITY_EXCEEDED',
        message: 'Live stream capacity temporarily reached on this server instance.',
      });
    }

    const ipCount = this.activeConnectionsByIp.get(ip) || 0;
    if (ipCount >= this.maxConnectionsPerIp) {
      throw new BadRequestException({
        code: 'TOO_MANY_SSE_CONNECTIONS',
        message: `Too many active stream connections from this IP (limit: ${this.maxConnectionsPerIp})`,
      });
    }

    this.totalActiveConnections += 1;
    this.activeConnectionsByIp.set(ip, ipCount + 1);
    this.activeConnectionsByMatch.set(
      params.matchId,
      (this.activeConnectionsByMatch.get(params.matchId) || 0) + 1,
    );
    this.metricsService?.scoringActiveSseConnections.set(this.totalActiveConnections);

    return new Observable<MessageEvent>(subscriber => {
      let lastDeliveredSeq = params.lastEventId ?? 0;

      // 1. Emit initial scoreboard snapshot on connect
      const initialSeq = params.initialScoreboard.seq || 0;
      subscriber.next({
        id: String(initialSeq),
        type: 'scoreboard',
        data: {
          seq: initialSeq,
          type: 'SNAPSHOT',
          scoreboard: params.initialScoreboard,
        },
      });
      if (initialSeq > lastDeliveredSeq) {
        lastDeliveredSeq = initialSeq;
      }

      // 2. If Last-Event-ID indicated missed events, emit catch-up sequence notices
      if (params.missedEvents && params.missedEvents.length > 0) {
        for (const m of params.missedEvents) {
          if (m.seq > (params.lastEventId ?? 0)) {
            subscriber.next({
              id: String(m.seq),
              type: 'match_event',
              data: {
                seq: m.seq,
                type: m.type,
                scoreboard: params.initialScoreboard,
              },
            });
            lastDeliveredSeq = Math.max(lastDeliveredSeq, m.seq);
          }
        }
      }

      // 3. Register multiplexed listener for matchId
      let listenerSet = this.localChannelSubscribers.get(params.matchId);
      if (!listenerSet) {
        listenerSet = new Set();
        this.localChannelSubscribers.set(params.matchId, listenerSet);
      }

      const listener = (payload: ScoringStreamPayload) => {
        if (payload.kind === 'LEASE_TAKEOVER') {
          subscriber.next({
            type: 'lease_takeover',
            data: {
              matchId: payload.matchId,
              previousHolderUserId: payload.previousHolderUserId,
              newHolderUserId: payload.newHolderUserId,
              reason: payload.reason,
            },
          });
          return;
        }

        // Guarantee monotonic seq delivery per client
        if (payload.seq <= lastDeliveredSeq) {
          return;
        }
        lastDeliveredSeq = payload.seq;
        subscriber.next({
          id: String(payload.seq),
          type: 'match_event',
          data: {
            seq: payload.seq,
            type: payload.type,
            scoreboard: payload.scoreboard,
            ...(payload.highlights ? { highlights: payload.highlights } : {}),
          },
        });
      };

      listenerSet.add(listener);
      this.ensureChannelSubscribed(params.matchId).catch(err => {
        this.logger.warn(
          `Failed to subscribe scoring stream channel for match ${params.matchId}: ${(err as Error)?.message}`,
        );
      });

      // 4. Periodic heartbeat
      const heartbeatInterval = setInterval(() => {
        subscriber.next({
          type: 'heartbeat',
          data: '',
        });
      }, this.HEARTBEAT_INTERVAL_MS);

      const idleTimeout = setTimeout(() => {
        this.logger.debug(`Closing match SSE stream after idle timeout (${params.matchId})`);
        subscriber.complete();
      }, this.IDLE_TIMEOUT_MS);

      // 5. Cleanup on disconnect
      return () => {
        clearInterval(heartbeatInterval);
        clearTimeout(idleTimeout);

        const setRef = this.localChannelSubscribers.get(params.matchId);
        if (setRef) {
          setRef.delete(listener);
        }
        void this.maybeTeardownChannelSubscription(params.matchId);

        this.totalActiveConnections = Math.max(0, this.totalActiveConnections - 1);
        const remIp = Math.max(0, (this.activeConnectionsByIp.get(ip) || 1) - 1);
        if (remIp === 0) this.activeConnectionsByIp.delete(ip);
        else this.activeConnectionsByIp.set(ip, remIp);

        const remMatch = Math.max(0, (this.activeConnectionsByMatch.get(params.matchId) || 1) - 1);
        if (remMatch === 0) this.activeConnectionsByMatch.delete(params.matchId);
        else this.activeConnectionsByMatch.set(params.matchId, remMatch);

        this.metricsService?.scoringActiveSseConnections.set(this.totalActiveConnections);
      };
    });
  }

  async onModuleDestroy() {
    for (const [matchId, sub] of this.redisChannelSubs.entries()) {
      await sub.unsubscribe(this.getChannelName(matchId)).catch(() => {});
      await sub.disconnect().catch(() => {});
    }
    this.redisChannelSubs.clear();
    this.localChannelSubscribers.clear();
  }
}
