import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ScoringService } from '../services/scoring.service';
import { FollowMatchDto } from '../dto/match-follow.dto';

@ApiTags('Player Followed Matches')
@ApiBearerAuth()
@Controller('me')
export class PlayerMatchFollowController {
  constructor(private readonly scoringService: ScoringService) {}

  @Get('following/matches')
  @ApiOperation({ summary: 'List matches followed by current user with live summaries' })
  async listFollowingMatches(@Req() req: any) {
    return this.scoringService.listFollowingMatches(req.user.userId);
  }

  @Get('matches/:idOrShareToken/follow')
  @ApiOperation({ summary: 'Check follow status & push granularity for a match' })
  async getFollowStatus(@Param('idOrShareToken') idOrShareToken: string, @Req() req: any) {
    return this.scoringService.getFollowStatus(idOrShareToken, req.user);
  }

  @Post('matches/:idOrShareToken/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Follow a match for milestone/result push notifications' })
  async followMatch(
    @Param('idOrShareToken') idOrShareToken: string,
    @Body() dto: FollowMatchDto,
    @Req() req: any,
  ) {
    return this.scoringService.followMatch(idOrShareToken, req.user, dto);
  }

  @Delete('matches/:idOrShareToken/follow')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unfollow a match' })
  async unfollowMatch(@Param('idOrShareToken') idOrShareToken: string, @Req() req: any) {
    return this.scoringService.unfollowMatch(idOrShareToken, req.user);
  }
}
