import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Post,
  Query,
  Req,
  Res,
  Sse,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Observable } from 'rxjs';
import { Response } from 'express';
import { Public } from '../../../common/decorators/public.decorator';
import { OptionalAuthInterceptor } from '../../../common/interceptors/optional-auth.interceptor';
import { ScoringService } from '../services/scoring.service';
import { ClaimParticipantDto, LiveMatchesQueryDto } from '../dto/scoring.dto';

@ApiTags('Public & Player Matches')
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller()
export class PublicMatchController {
  constructor(private readonly scoringService: ScoringService) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'List live & paused public matches (excluding minors, 5s cached)' })
  async listLive(@Query() query: LiveMatchesQueryDto, @Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=10');
    return this.scoringService.listLivePublicMatches(query);
  }

  @Public()
  @Get('venues/:venueId/matches')
  @ApiOperation({ summary: 'List public matches for a venue (excluding minors)' })
  async listVenueMatches(
    @Param('venueId') venueId: string,
    @Query('status') status: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=10');
    return this.scoringService.listVenuePublicMatches(venueId, status);
  }

  @Public()
  @UseInterceptors(OptionalAuthInterceptor)
  @Get('matches/:idOrShareToken')
  @ApiOperation({
    summary: 'Public/shared match view respecting visibility matrix (404 when denied)',
  })
  async getMatch(
    @Param('idOrShareToken') idOrShareToken: string,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { dto, cacheablePublic } = await this.scoringService.getPublicMatchWithPolicy(
      idOrShareToken,
      req.user,
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('ETag', `"${dto.lastSeq}"`);
    res.setHeader(
      'Cache-Control',
      cacheablePublic
        ? 'public, max-age=2, s-maxage=2, stale-while-revalidate=5'
        : 'private, no-store',
    );
    return dto;
  }

  @Public()
  @UseInterceptors(OptionalAuthInterceptor)
  @Get('matches/:idOrShareToken/state')
  @ApiOperation({
    summary: 'Point-in-time match state projection for live replay scrubber (?atSeq=N)',
  })
  async getMatchState(
    @Param('idOrShareToken') idOrShareToken: string,
    @Query('atSeq') atSeqRaw: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    let atSeq: number | undefined;
    if (atSeqRaw !== undefined) {
      if (!/^\d+$/.test(atSeqRaw.trim())) {
        throw new BadRequestException({
          code: 'INVALID_AT_SEQ',
          message: 'atSeq must be a non-negative integer',
        });
      }
      atSeq = parseInt(atSeqRaw.trim(), 10);
    }

    const { dto, isHistorical, cacheablePublic } = await this.scoringService.getPublicMatchState(
      idOrShareToken,
      atSeq,
      req.user,
    );
    const etag = `"${dto.lastSeq}-v${dto.stateVersion}"`;
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      cacheablePublic && isHistorical
        ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=600'
        : cacheablePublic
          ? 'public, max-age=2, s-maxage=2, stale-while-revalidate=5'
          : 'private, no-store',
    );
    if (ifNoneMatch && ifNoneMatch === etag) {
      res.status(HttpStatus.NOT_MODIFIED);
      return;
    }
    return dto;
  }

  @Public()
  @UseInterceptors(OptionalAuthInterceptor)
  @Get('matches/:idOrShareToken/scoreboard')
  @ApiOperation({ summary: 'Polling fallback scoreboard endpoint with ETag = seq' })
  async getScoreboard(
    @Param('idOrShareToken') idOrShareToken: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { payload: data, cacheablePublic } =
      await this.scoringService.getPublicScoreboardWithPolicy(idOrShareToken, req.user);
    const etag = `"${data.seq}"`;
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      cacheablePublic
        ? 'public, max-age=2, s-maxage=2, stale-while-revalidate=5'
        : 'private, no-store',
    );
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === String(data.seq))) {
      res.status(HttpStatus.NOT_MODIFIED);
      return;
    }
    return data;
  }

  @Public()
  @UseInterceptors(OptionalAuthInterceptor)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Sse('matches/:idOrShareToken/stream')
  @ApiOperation({ summary: 'Realtime SSE scoreboard stream with Last-Event-ID resume & heartbeat' })
  async streamMatch(
    @Param('idOrShareToken') idOrShareToken: string,
    @Headers('last-event-id') lastEventIdHeader: string | undefined,
    @Req() req: any,
  ): Promise<Observable<MessageEvent>> {
    const lastEventId =
      lastEventIdHeader !== undefined && /^\d+$/.test(lastEventIdHeader.trim())
        ? parseInt(lastEventIdHeader.trim(), 10)
        : undefined;
    return this.scoringService.openPublicMatchStream(idOrShareToken, req.user, req.ip, lastEventId);
  }

  @ApiBearerAuth()
  @Post('matches/:id/claim')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Claim a participant slot in a match using a single-use code' })
  async claimParticipant(
    @Param('id') id: string,
    @Body() dto: ClaimParticipantDto,
    @Req() req: any,
  ) {
    return this.scoringService.claimParticipant(id, req.user.userId, dto.code, dto.isMinor);
  }

  @ApiBearerAuth()
  @Post('matches/:id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline participant link in a match' })
  async declineParticipant(@Param('id') id: string, @Req() req: any) {
    return this.scoringService.declineParticipant(id, req.user.userId);
  }

  @ApiBearerAuth()
  @Post('matches/:id/remove-me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Irreversibly anonymise your display name in a shared match' })
  async removeMe(@Param('id') id: string, @Req() req: any) {
    return this.scoringService.removeMeFromMatch(
      id,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }
}
