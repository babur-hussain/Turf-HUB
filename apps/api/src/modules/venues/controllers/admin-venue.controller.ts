import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AdminVenueService } from '../services/admin-venue.service';
import { AdminVenueQueryDto, RejectVenueDto, PauseVenueDto } from '../dto/admin-venue.dto';

@ApiTags('Admin Venues')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/venues')
export class AdminVenueController {
  constructor(private readonly adminVenueService: AdminVenueService) {}

  @Get()
  @ApiOperation({ summary: 'List all venues with administrative filters' })
  @ApiResponse({ status: 200, description: 'Filtered venues list' })
  async listVenues(@Query() query: AdminVenueQueryDto) {
    return this.adminVenueService.listVenues(query);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve venue moving it from PENDING_REVIEW to LIVE' })
  @ApiResponse({ status: 200, description: 'Venue approved' })
  async approveVenue(@Param('id') id: string, @Req() req: any) {
    const actorId = req.user?.userId || 'admin';
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.adminVenueService.approveVenue(id, actorId, ip, userAgent);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject venue review with reason' })
  @ApiResponse({ status: 200, description: 'Venue rejected' })
  async rejectVenue(@Param('id') id: string, @Body() dto: RejectVenueDto, @Req() req: any) {
    const actorId = req.user?.userId || 'admin';
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.adminVenueService.rejectVenue(id, dto.reason, actorId, ip, userAgent);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Administratively pause a venue' })
  @ApiResponse({ status: 200, description: 'Venue paused' })
  async pauseVenue(@Param('id') id: string, @Body() dto: PauseVenueDto, @Req() req: any) {
    const actorId = req.user?.userId || 'admin';
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.adminVenueService.pauseVenue(id, dto.reason, actorId, ip, userAgent);
  }
}
