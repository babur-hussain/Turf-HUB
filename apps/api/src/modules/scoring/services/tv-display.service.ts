import {
  BadRequestException,
  ConflictException,
  Injectable,
  MessageEvent,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { Observable } from 'rxjs';
import { RedisService } from '../../../database/redis.service';
import { runInTenantContext } from '../../../common/tenant/tenant-context';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { MatchRepository } from '../repositories/match.repository';
import { EventStoreService } from './event-store.service';
import { TvDisplayRepository } from '../repositories/tv-display.repository';
import { ClaimTvPairingDto, UpdateTvDisplayDto } from '../dto/tv-display.dto';
import { AuthenticatedTvDevice } from '../guards/device-auth.guard';
import { toPublicLiveSummaryDto, toPublicMatchDto } from '../utils/public-match.serializer';

const PAIRING_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function generatePairingCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PAIRING_CHARSET[bytes[i]! % PAIRING_CHARSET.length];
  }
  return out;
}

@Injectable()
export class TvDisplayService {
  constructor(
    private readonly displayRepo: TvDisplayRepository,
    private readonly matchRepo: MatchRepository,
    private readonly venueRepo: VenueRepository,
    private readonly groundRepo: GroundRepository,
    private readonly eventStore: EventStoreService,
    private readonly redisService: RedisService,
  ) {}

  async startPairingSession() {
    const secret = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generatePairingCode(6);
      try {
        await this.displayRepo.createPairingSession({
          code,
          deviceSecretHash: sha256(secret),
          expiresAt,
        });
        return { code, secret, expiresAt };
      } catch {
        // Retry on rare code collision
      }
    }
    throw new ConflictException({
      code: 'PAIRING_CODE_COLLISION',
      message: 'Unable to allocate TV pairing code, please retry',
    });
  }

  async getPairingStatus(code: string, secret: string) {
    const session = await this.displayRepo.findPairingByCode(code);
    if (!session) {
      throw new NotFoundException({
        code: 'PAIRING_SESSION_NOT_FOUND',
        message: 'Pairing code expired or invalid',
      });
    }

    if (session.deviceSecretHash !== sha256(secret)) {
      throw new NotFoundException({
        code: 'PAIRING_SESSION_NOT_FOUND',
        message: 'Pairing code expired or invalid',
      });
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      return { status: 'EXPIRED' as const };
    }

    if (session.status === 'CLAIMED' && session.displayId) {
      const claimRedisKey = `tv:pairing:token:${session._id.toString()}`;
      const rawToken = await this.redisService.get(claimRedisKey);
      if (rawToken) {
        await this.redisService.del(claimRedisKey);
        return {
          status: 'CLAIMED' as const,
          deviceToken: rawToken,
          displayId: session.displayId.toString(),
        };
      }
      return {
        status: 'CLAIMED' as const,
        displayId: session.displayId.toString(),
      };
    }

    return { status: session.status };
  }

  async claimPairingCode(ownerUserId: string, dto: ClaimTvPairingDto) {
    const venue = await this.venueRepo.findById(dto.venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    if (dto.groundId) {
      const ground = await this.groundRepo.findById(dto.groundId);
      if (!ground || ground.venueId?.toString() !== dto.venueId) {
        throw new BadRequestException({
          code: 'INVALID_GROUND',
          message: 'Ground does not belong to selected venue',
        });
      }
    }

    const session = await this.displayRepo.findPairingByCode(dto.code);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new NotFoundException({
        code: 'PAIRING_CODE_EXPIRED',
        message: 'Pairing code not found or expired',
      });
    }
    if (session.status !== 'PENDING') {
      throw new ConflictException({
        code: 'PAIRING_CODE_ALREADY_CLAIMED',
        message: 'Pairing code was already used',
      });
    }

    const rawDeviceToken = crypto.randomBytes(32).toString('base64url');
    const created = await this.displayRepo.create({
      venueId: new Types.ObjectId(dto.venueId),
      groundId: dto.groundId ? new Types.ObjectId(dto.groundId) : undefined,
      name: dto.name.trim(),
      mode: 'AUTO',
      theme: 'dark',
      lang: 'en',
      deviceTokenHash: sha256(rawDeviceToken),
      revoked: false,
      pairedAt: new Date(),
      lastSeenAt: new Date(),
      pairedByUserId: new Types.ObjectId(ownerUserId),
    });

    const claimed = await this.displayRepo.markPairingClaimed(session._id, created._id);
    if (!claimed) {
      throw new ConflictException({
        code: 'PAIRING_CODE_ALREADY_CLAIMED',
        message: 'Pairing code was already claimed concurrently',
      });
    }

    await this.redisService.set(`tv:pairing:token:${session._id.toString()}`, rawDeviceToken, 120);

    return this.sanitizeDisplay(created);
  }

  private sanitizeDisplay(doc: any) {
    const lastSeen = doc.lastSeenAt ? new Date(doc.lastSeenAt).getTime() : 0;
    return {
      id: doc._id.toString(),
      venueId: doc.venueId.toString(),
      groundId: doc.groundId?.toString() || null,
      name: doc.name,
      mode: doc.mode,
      pinnedMatchId: doc.pinnedMatchId?.toString() || null,
      theme: doc.theme,
      lang: doc.lang,
      revoked: Boolean(doc.revoked),
      pairedAt: doc.pairedAt,
      lastSeenAt: doc.lastSeenAt || null,
      isOnline: Boolean(lastSeen && Date.now() - lastSeen <= 90_000),
    };
  }

  async listDisplays(venueId?: string) {
    const docs = await this.displayRepo.listActiveDisplaysForTenant(venueId);
    return {
      data: docs.map(d => this.sanitizeDisplay(d)),
    };
  }

  async updateDisplay(id: string, dto: UpdateTvDisplayDto) {
    const current = await this.displayRepo.findByIdForTenant(id);
    if (!current) {
      throw new NotFoundException({ code: 'DISPLAY_NOT_FOUND', message: 'Display not found' });
    }

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, unknown> = {};
    if (dto.name !== undefined) $set.name = dto.name.trim();
    if (dto.mode !== undefined) $set.mode = dto.mode;
    if (dto.theme !== undefined) $set.theme = dto.theme;
    if (dto.lang !== undefined) $set.lang = dto.lang;

    if (dto.groundId === null) {
      $unset.groundId = 1;
    } else if (dto.groundId !== undefined) {
      $set.groundId = new Types.ObjectId(dto.groundId);
    }

    if (dto.pinnedMatchId === null) {
      $unset.pinnedMatchId = 1;
    } else if (dto.pinnedMatchId !== undefined) {
      $set.pinnedMatchId = new Types.ObjectId(dto.pinnedMatchId);
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys($set).length > 0) updateDoc.$set = $set;
    if (Object.keys($unset).length > 0) updateDoc.$unset = $unset;

    const updated = await this.displayRepo.updateDisplayForTenant(id, updateDoc);
    if (!updated) {
      throw new NotFoundException({ code: 'DISPLAY_NOT_FOUND', message: 'Display not found' });
    }

    const sanitized = this.sanitizeDisplay(updated);
    await this.redisService.publish(
      `tv:display:${id}`,
      JSON.stringify({ kind: 'DISPLAY_CONFIG_UPDATED', display: sanitized }),
    );
    return sanitized;
  }

  async revokeDisplay(id: string) {
    const revoked = await this.displayRepo.revokeDisplayForTenant(id);
    if (!revoked) {
      throw new NotFoundException({ code: 'DISPLAY_NOT_FOUND', message: 'Display not found' });
    }

    await this.redisService.publish(
      `tv:display:${id}`,
      JSON.stringify({ kind: 'DISPLAY_REVOKED', displayId: id }),
    );
    return { id, revoked: true };
  }

  async getDisplayBootstrap(tv: AuthenticatedTvDevice) {
    const [venue] = await this.venueRepo.findPublicVenuesByIds([tv.venueId], 'name address.city');
    const venueInfo = {
      venueName: venue?.name || 'TurfHub Arena',
      city: venue?.address?.city || '',
    };

    const publicVenueMatches = await this.matchRepo.findVenuePublicMatches(
      tv.venueId,
      undefined,
      30,
    );

    let activeMatchDoc = null;
    if (tv.mode === 'PINNED' && tv.pinnedMatchId) {
      const pinned = await this.matchRepo.findByIdPublicSafe(tv.pinnedMatchId);
      if (
        pinned &&
        pinned.tenantId.toString() === tv.tenantId &&
        !pinned.isHidden &&
        !(pinned.participants || []).some(p => p.isMinor)
      ) {
        activeMatchDoc = pinned;
      }
    } else if (tv.mode === 'AUTO') {
      const liveCandidates = publicVenueMatches.filter(
        m => m.status === 'LIVE' || m.status === 'PAUSED',
      );
      if (tv.groundId) {
        activeMatchDoc =
          liveCandidates.find(m => m.groundId?.toString() === tv.groundId) ||
          liveCandidates[0] ||
          null;
      } else {
        activeMatchDoc = liveCandidates[0] || null;
      }
    }

    let activeMatch = null;
    if (activeMatchDoc) {
      const loaded = await runInTenantContext({ tenantId: tv.tenantId, isSystem: true }, () =>
        this.eventStore.loadCurrentState(activeMatchDoc!, undefined, new Date().toISOString()),
      );
      activeMatch = toPublicMatchDto(activeMatchDoc, loaded.projections, venueInfo);
    }

    // Idle payload strictly zero-PII & excludes minors
    const schedule = publicVenueMatches
      .filter(m => m.status === 'SCHEDULED' || m.status === 'LIVE')
      .slice(0, 6)
      .map(m => toPublicLiveSummaryDto(m, venueInfo));

    const recentFinals = publicVenueMatches
      .filter(m => m.status === 'COMPLETED')
      .slice(0, 4)
      .map(m => toPublicLiveSummaryDto(m, venueInfo));

    return {
      display: {
        displayId: tv.displayId,
        venueId: tv.venueId,
        groundId: tv.groundId,
        name: tv.name,
        mode: tv.mode,
        pinnedMatchId: tv.pinnedMatchId,
        theme: tv.theme,
        lang: tv.lang,
      },
      venue: venueInfo,
      activeMatch,
      idleData: {
        schedule,
        recentFinals,
        bookUrl: `${process.env.NEXT_PUBLIC_APP_URL || 'https://turfhost.lfvs.in'}/venues/${tv.venueId}`,
      },
    };
  }

  async openDisplayStream(tv: AuthenticatedTvDevice): Promise<Observable<MessageEvent>> {
    const initial = await this.getDisplayBootstrap(tv);
    const activeMatchId = initial.activeMatch?.id;

    return new Observable<MessageEvent>(observer => {
      const sub = this.redisService.createSubscriber();
      const channels = [`tv:display:${tv.displayId}`];
      if (activeMatchId) {
        channels.push(`match:events:${activeMatchId}`);
      }

      observer.next({
        type: 'bootstrap',
        data: initial,
      });

      const heartbeat = setInterval(() => {
        try {
          observer.next({
            type: 'heartbeat',
            data: { ts: Date.now() },
          });
        } catch {
          // Stream closed
        }
      }, 25_000);

      void (async () => {
        for (const ch of channels) {
          await sub.subscribe(ch, raw => {
            try {
              const parsed = JSON.parse(raw);
              observer.next({
                type: 'message',
                data: parsed,
              });
            } catch {
              // Ignore malformed message
            }
          });
        }
      })();

      return () => {
        clearInterval(heartbeat);
        for (const ch of channels) {
          void sub.unsubscribe(ch).catch(() => {});
        }
        void sub.disconnect().catch(() => {});
      };
    });
  }
}
