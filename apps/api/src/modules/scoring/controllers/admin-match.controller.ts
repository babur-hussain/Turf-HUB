import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ApprovalRequestsService } from '../../admin/services/approval-requests.service';
import { ApprovalAction } from '../../admin/schemas/approval-request.schema';
import { ScoringService } from '../services/scoring.service';
import { AdminCorrectMatchDto, AdminHideMatchDto, AdminMatchQueryDto } from '../dto/scoring.dto';

@ApiTags('Admin Matches')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/matches')
export class AdminMatchController {
  constructor(
    private readonly scoringService: ScoringService,
    private readonly approvalRequestsService: ApprovalRequestsService,
    private readonly configService: ConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List matches across all tenants with filters (Admin only)' })
  async listAll(@Query() query: AdminMatchQueryDto) {
    return this.scoringService.adminListMatches(query);
  }

  @Post(':id/correct')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Correct a match beyond the owner correction window (uses Maker-Checker if ADMIN_MAKER_CHECKER=true)',
  })
  async correctMatch(
    @Param('id') matchId: string,
    @Body() dto: AdminCorrectMatchDto,
    @CurrentUser('userId') adminId: string,
    @CurrentUser('name') adminName: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const makerCheckerEnabled =
      this.configService.get('ADMIN_MAKER_CHECKER') === true ||
      this.configService.get('ADMIN_MAKER_CHECKER') === 'true';

    if (makerCheckerEnabled) {
      const request = await this.approvalRequestsService.create(
        {
          action: ApprovalAction.CORRECT_MATCH_RESULT,
          params: { matchId, dto },
          reason: dto.reason,
        },
        adminId,
        adminName || 'Admin',
        ip,
        userAgent,
      );
      return {
        pendingApproval: true,
        approvalRequestId: request._id.toString(),
        message: 'Correction queued for second-admin dual-custody approval.',
      };
    }

    return this.scoringService.adminCorrectMatch(matchId, adminId, dto, ip, userAgent);
  }

  @Post(':id/hide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hide match from all non-owner views (Moderation)' })
  async hideMatch(
    @Param('id') matchId: string,
    @Body() dto: AdminHideMatchDto,
    @CurrentUser('userId') adminId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.scoringService.adminHideMatch(matchId, adminId, dto.reason, ip, userAgent);
  }

  @Post(':id/unhide')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore hidden match visibility' })
  async unhideMatch(
    @Param('id') matchId: string,
    @CurrentUser('userId') adminId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.scoringService.adminUnhideMatch(matchId, adminId, ip, userAgent);
  }
}
