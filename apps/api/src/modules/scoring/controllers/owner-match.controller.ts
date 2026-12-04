import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { LifecycleEventType } from '@turfhub/scoring-engine';
import { TenantPermission, UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireTenant } from '../../../common/decorators/tenant.decorator';
import { RequireTenantPermission } from '../../../common/decorators/permission.decorator';
import { TenantPermissionGuard } from '../../../common/guards/tenant-permission.guard';
import { ScoringService } from '../services/scoring.service';
import { ScorerLeaseService } from '../services/scorer-lease.service';
import {
  AbandonMatchDto,
  AddParticipantDto,
  AppendEventBatchDto,
  AppendEventDto,
  ChangeDepthDto,
  CorrectionBatchDto,
  CreateMatchDto,
  LifecycleActionDto,
  OwnerMatchEventsQueryDto,
  OwnerMatchQueryDto,
  OwnerSuggestionsQueryDto,
  RemoveParticipantDto,
  TakeoverLeaseDto,
  UndoMatchDto,
  UpdateMatchDto,
} from '../dto/scoring.dto';

@ApiTags('Owner Matches & Scoring')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Tenant ID context' })
@Controller('owner/matches')
@RequireTenant()
@Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
@UseGuards(TenantPermissionGuard)
export class OwnerMatchController {
  constructor(
    private readonly scoringService: ScoringService,
    private readonly leaseService: ScorerLeaseService,
  ) {}

  @Post()
  @RequireTenantPermission(TenantPermission.MATCH_CREATE)
  @ApiOperation({ summary: 'Create a scorable match (optionally linked to a confirmed booking)' })
  @ApiResponse({ status: 201, description: 'Match created with initial MATCH_CREATED event' })
  async createMatch(@Body() dto: CreateMatchDto, @Req() req: any) {
    return this.scoringService.createMatch(dto, req.user.userId, req.ip, req.headers['user-agent']);
  }

  @Get()
  @RequireTenantPermission(TenantPermission.MATCH_VIEW)
  @ApiOperation({ summary: 'List matches for tenant with cursor pagination and filters' })
  async listMatches(@Query() query: OwnerMatchQueryDto) {
    return this.scoringService.listOwnerMatches(query);
  }

  @Get('suggestions')
  @RequireTenantPermission(TenantPermission.MATCH_VIEW)
  @ApiOperation({
    summary:
      'Get smart sport/pack/depth/team suggestions for a ground or confirmed booking (zero PII)',
  })
  async getSuggestions(@Query() query: OwnerSuggestionsQueryDto) {
    return this.scoringService.getMatchSuggestions(query);
  }

  @Get(':id')
  @RequireTenantPermission(TenantPermission.MATCH_VIEW)
  @ApiOperation({ summary: 'Get match details, current state, and all projections' })
  async getMatch(@Param('id') id: string) {
    return this.scoringService.getOwnerMatch(id);
  }

  @Get(':id/events')
  @RequireTenantPermission(TenantPermission.MATCH_VIEW)
  @ApiOperation({
    summary: 'Cursor-paginated append-only events for match history & corrections drawer',
  })
  async listMatchEvents(@Param('id') id: string, @Query() query: OwnerMatchEventsQueryDto) {
    return this.scoringService.listOwnerMatchEvents(id, query);
  }

  @Patch(':id')
  @RequireTenantPermission(TenantPermission.MATCH_CREATE)
  @ApiOperation({
    summary: 'Update match metadata (teams/participants editable only before start)',
  })
  async updateMatch(@Param('id') id: string, @Body() dto: UpdateMatchDto, @Req() req: any) {
    return this.scoringService.updateOwnerMatch(
      id,
      dto,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/events')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({ summary: 'Append a single idempotent scoring event' })
  async appendEvent(@Param('id') id: string, @Body() dto: AppendEventDto, @Req() req: any) {
    return this.scoringService.appendOwnerEvents(
      id,
      req.user.userId,
      [dto],
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/events/batch')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Atomically append up to 20 scoring events (all-or-nothing)' })
  async appendBatch(@Param('id') id: string, @Body() dto: AppendEventBatchDto, @Req() req: any) {
    return this.scoringService.appendOwnerEvents(
      id,
      req.user.userId,
      dto.events,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/undo')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Append UNDO event to void prior event(s) cleanly' })
  async undo(@Param('id') id: string, @Body() dto: UndoMatchDto, @Req() req: any) {
    return this.scoringService.undoOwnerMatch(
      id,
      req.user.userId,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/corrections')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_CORRECT)
  @ApiOperation({ summary: 'Atomic correction batch (void + replacement with reason)' })
  async correct(@Param('id') id: string, @Body() dto: CorrectionBatchDto, @Req() req: any) {
    return this.scoringService.correctOwnerMatch(
      id,
      req.user.userId,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Start a scheduled match' })
  async start(@Param('id') id: string, @Body() dto: LifecycleActionDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_STARTED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Pause a live match' })
  async pause(@Param('id') id: string, @Body() dto: LifecycleActionDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_PAUSED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Resume a paused match' })
  async resume(@Param('id') id: string, @Body() dto: LifecycleActionDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_RESUMED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'End match and compute official result' })
  async end(@Param('id') id: string, @Body() dto: LifecycleActionDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_ENDED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/abandon')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Abandon match with reason' })
  async abandon(@Param('id') id: string, @Body() dto: AbandonMatchDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_ABANDONED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_DELETE)
  @ApiOperation({ summary: 'Cancel match before start (OWNER/MANAGER only)' })
  async cancel(@Param('id') id: string, @Body() dto: LifecycleActionDto, @Req() req: any) {
    return this.scoringService.lifecycleTransition(
      id,
      req.user.userId,
      LifecycleEventType.MATCH_CANCELLED,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/scorer/claim')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Claim or renew exclusive scorer lease for this match' })
  async claimLease(@Param('id') id: string, @Req() req: any) {
    return this.leaseService.claimOrRenew(id, req.user.userId);
  }

  @Post(':id/scorer/release')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Release active scorer lease' })
  async releaseLease(@Param('id') id: string, @Req() req: any) {
    return this.leaseService.release(id, req.user.userId);
  }

  @Post(':id/scorer/takeover')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_CORRECT)
  @ApiOperation({ summary: 'Force scorer lease takeover with reason (OWNER/MANAGER only)' })
  async takeoverLease(@Param('id') id: string, @Body() dto: TakeoverLeaseDto, @Req() req: any) {
    return this.scoringService.takeoverLeaseWithNotify(
      id,
      req.user.userId,
      dto.reason,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/participants')
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Add guest participant by displayName (never phone)' })
  async addParticipant(@Param('id') id: string, @Body() dto: AddParticipantDto, @Req() req: any) {
    return this.scoringService.addParticipant(id, req.user.userId, dto);
  }

  @Delete(':id/participants/:participantId')
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Remove participant (via removal event)' })
  async removeParticipant(
    @Param('id') id: string,
    @Param('participantId') participantId: string,
    @Body() dto: RemoveParticipantDto,
    @Req() req: any,
  ) {
    return this.scoringService.removeParticipant(id, participantId, req.user.userId, dto?.reason);
  }

  @Post(':id/participants/:participantId/claim-codes')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Generate one-time claim code & QR payload for a participant' })
  async generateClaimCode(@Param('id') id: string, @Param('participantId') participantId: string) {
    return this.scoringService.generateParticipantClaimCode(id, participantId);
  }

  @Post(':id/depth')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Change scoring depth (emits DEPTH_CHANGED; rejects unsafe upgrades)' })
  async changeDepth(@Param('id') id: string, @Body() dto: ChangeDepthDto, @Req() req: any) {
    return this.scoringService.changeMatchDepth(
      id,
      req.user.userId,
      dto,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post(':id/share/rotate')
  @HttpCode(HttpStatus.OK)
  @RequireTenantPermission(TenantPermission.MATCH_SCORE)
  @ApiOperation({ summary: 'Rotate unguessable share link token (invalidating previous links)' })
  async rotateShare(@Param('id') id: string, @Req() req: any) {
    return this.scoringService.rotateShareToken(
      id,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }
}
