import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TenantPermission, UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireTenant } from '../../../common/decorators/tenant.decorator';
import { RequireTenantPermission } from '../../../common/decorators/permission.decorator';
import { TenantPermissionGuard } from '../../../common/guards/tenant-permission.guard';
import { BookingsForScoringQueryDto, RecentParticipantsQueryDto } from '../dto/scoring.dto';
import { ScoringService } from '../services/scoring.service';

@ApiTags('Owner Matches & Scoring')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Tenant ID context' })
@Controller('owner')
@RequireTenant()
@Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
@UseGuards(TenantPermissionGuard)
export class OwnerScoringContextController {
  constructor(@Inject(ScoringService) private readonly scoringService: ScoringService) {}

  @Get('participants/recent')
  @RequireTenantPermission(TenantPermission.MATCH_CREATE)
  @ApiOperation({
    summary: 'Recent participant display names at this tenant (last 90 days, max 50, zero PII)',
  })
  async getRecentParticipants(@Query() query: RecentParticipantsQueryDto) {
    return this.scoringService.listRecentParticipants(query);
  }

  @Get('bookings/for-scoring')
  @RequireTenantPermission(TenantPermission.MATCH_VIEW)
  @ApiOperation({
    summary: 'Confirmed bookings for date paired with suggested scoring pack and linked matches',
  })
  async getBookingsForScoring(@Query() query: BookingsForScoringQueryDto) {
    return this.scoringService.listBookingsForScoring(query);
  }
}
