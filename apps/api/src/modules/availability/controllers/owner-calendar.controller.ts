import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiParam,
} from '@nestjs/swagger';
import { TenantRole } from '@turfhub/shared';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { OwnerCalendarService } from '../services/owner-calendar.service';
import {
  OwnerCalendarQueryWithVenueDto,
  OwnerDayCalendarQueryDto,
  OwnerRangeQueryDto,
  OwnerVenueDayCalendarResponseDto,
  OwnerGroundRangeCalendarResponseDto,
  OwnerVenueOccupancyResponseDto,
} from '../dto/owner-calendar.dto';

@ApiTags('Owner - Calendar & Occupancy')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', description: 'Tenant context ID', required: true })
@UseGuards(FirebaseAuthGuard, RolesGuard)
@RequireTenant()
@TenantRoles(TenantRole.OWNER, TenantRole.MANAGER, TenantRole.STAFF)
@Controller('owner')
export class OwnerCalendarController {
  constructor(private readonly calendarService: OwnerCalendarService) {}

  @Get('calendar')
  @ApiOperation({
    summary: 'Get full day slot calendar for a venue (query parameter alias)',
  })
  @ApiResponse({ status: 200, type: OwnerVenueDayCalendarResponseDto })
  async getCalendarAlias(
    @Query() query: OwnerCalendarQueryWithVenueDto,
  ): Promise<OwnerVenueDayCalendarResponseDto> {
    return this.calendarService.getVenueDayCalendar(query.venueId, query.date);
  }

  @Get('venues/:venueId/calendar')
  @ApiOperation({
    summary: 'Get full day slot calendar for all grounds of a venue',
    description:
      'Returns all slot details (AVAILABLE, HELD, BOOKED, BLOCKED, block reasons, hold expiries, booking IDs). Scoped to tenant repository.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  @ApiResponse({ status: 200, type: OwnerVenueDayCalendarResponseDto })
  async getVenueDayCalendar(
    @Param('venueId') venueId: string,
    @Query() query: OwnerDayCalendarQueryDto,
  ): Promise<OwnerVenueDayCalendarResponseDto> {
    return this.calendarService.getVenueDayCalendar(venueId, query.date);
  }

  @Get('grounds/:groundId/calendar')
  @ApiOperation({
    summary: 'Get range calendar and occupancy percentage for a ground (max 31 days)',
  })
  @ApiParam({ name: 'groundId', example: '6b033f3f7d1f10dac751f46d' })
  @ApiResponse({ status: 200, type: OwnerGroundRangeCalendarResponseDto })
  async getGroundRangeCalendar(
    @Param('groundId') groundId: string,
    @Query() query: OwnerRangeQueryDto,
  ): Promise<OwnerGroundRangeCalendarResponseDto> {
    return this.calendarService.getGroundRangeCalendar(groundId, query.from, query.to);
  }

  @Get('venues/:venueId/occupancy')
  @ApiOperation({
    summary: 'Get venue occupancy metrics and 7x24 hourly heatmap (max 31 days)',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  @ApiResponse({ status: 200, type: OwnerVenueOccupancyResponseDto })
  async getVenueOccupancy(
    @Param('venueId') venueId: string,
    @Query() query: OwnerRangeQueryDto,
  ): Promise<OwnerVenueOccupancyResponseDto> {
    return this.calendarService.getVenueOccupancy(venueId, query.from, query.to);
  }
}
