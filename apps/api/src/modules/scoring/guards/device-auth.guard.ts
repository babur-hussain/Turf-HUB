import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { TvDisplayRepository } from '../repositories/tv-display.repository';
import { RedisService } from '../../../database/redis.service';

export interface AuthenticatedTvDevice {
  displayId: string;
  tenantId: string;
  venueId: string;
  groundId?: string;
  name: string;
  mode: 'AUTO' | 'PINNED' | 'IDLE';
  pinnedMatchId?: string;
  theme: 'dark' | 'light' | 'high-contrast';
  lang: 'en' | 'hi';
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

@Injectable()
export class DeviceAuthGuard implements CanActivate {
  constructor(
    private readonly displayRepo: TvDisplayRepository,
    private readonly redisService: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    let token: string | undefined;

    const authHeader = req.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Device ')) {
      token = authHeader.slice('Device '.length).trim();
    } else if (typeof req.headers?.['x-device-token'] === 'string') {
      token = req.headers['x-device-token'].trim();
    } else if (typeof req.query?.deviceToken === 'string') {
      token = req.query.deviceToken.trim();
    }

    if (!token || token.length < 16) {
      throw new UnauthorizedException({
        code: 'DEVICE_TOKEN_REQUIRED',
        message: 'Valid TV device token is required',
      });
    }

    const display = await this.displayRepo.findActiveByTokenHash(sha256(token));
    if (!display || display.revoked) {
      throw new UnauthorizedException({
        code: 'DEVICE_REVOKED_OR_INVALID',
        message: 'TV pairing has expired or been revoked by owner',
      });
    }

    const displayId = display._id.toString();
    const seenKey = `tv:seen:${displayId}`;
    const alreadySeen = await this.redisService.get(seenKey);
    if (!alreadySeen) {
      await this.redisService.set(seenKey, '1', 30);
      await this.displayRepo.touchLastSeen(display._id);
    }

    const device: AuthenticatedTvDevice = {
      displayId,
      tenantId: display.tenantId.toString(),
      venueId: display.venueId.toString(),
      groundId: display.groundId?.toString(),
      name: display.name,
      mode: display.mode,
      pinnedMatchId: display.pinnedMatchId?.toString(),
      theme: display.theme,
      lang: display.lang,
    };
    req.tvDisplay = device;
    return true;
  }
}
