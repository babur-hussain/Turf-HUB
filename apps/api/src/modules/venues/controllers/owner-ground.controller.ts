import { Controller, Post, Get, Patch, Delete, Param, Body, Query, Req } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
} from '@nestjs/swagger';
import { TenantRole, GroundStatus } from '@turfhub/shared';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { OwnerGroundService } from '../services/owner-ground.service';
import { CreateGroundDto, UpdateGroundDto, BlockSlotsDto } from '../dto/ground.dto';

@ApiTags('Owner Grounds')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Tenant ID context' })
@RequireTenant()
@TenantRoles(TenantRole.OWNER, TenantRole.MANAGER)
@Controller('owner')
export class OwnerGroundController {
  constructor(private readonly groundService: OwnerGroundService) {}

  @Post('venues/:venueId/grounds')
  @ApiOperation({ summary: 'Create a ground under a venue' })
  @ApiResponse({ status: 201, description: 'Ground created' })
  async createGround(
    @Param('venueId') venueId: string,
    @Body() dto: CreateGroundDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.groundService.createGround(venueId, dto, userId, ip, userAgent);
  }

  @Get('venues/:venueId/grounds')
  @ApiOperation({ summary: 'List all grounds for a venue' })
  @ApiResponse({ status: 200, description: 'List of grounds' })
  async getGrounds(@Param('venueId') venueId: string) {
    return this.groundService.getGrounds(venueId);
  }

  @Get('grounds/:groundId')
  @ApiOperation({ summary: 'Get ground details by ID' })
  @ApiResponse({ status: 200, description: 'Ground details' })
  async getGroundById(@Param('groundId') groundId: string) {
    return this.groundService.getGroundById(groundId);
  }

  @Patch('grounds/:groundId')
  @ApiOperation({
    summary: 'Update ground details (regenerates available slots if operating hours change)',
  })
  @ApiResponse({ status: 200, description: 'Ground updated' })
  async updateGround(
    @Param('groundId') groundId: string,
    @Body() dto: UpdateGroundDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.groundService.updateGround(groundId, dto, userId, ip, userAgent);
  }

  @Patch('grounds/:groundId/status')
  @ApiOperation({ summary: 'Activate or deactivate a ground' })
  @ApiQuery({ name: 'status', enum: GroundStatus })
  @ApiQuery({ name: 'force', required: false, type: Boolean })
  @ApiResponse({ status: 200, description: 'Ground status updated' })
  async updateGroundStatus(
    @Param('groundId') groundId: string,
    @Query('status') status: GroundStatus,
    @Query('force') force: string,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    const isForce = force === 'true';
    return this.groundService.updateGroundStatus(groundId, status, isForce, userId, ip, userAgent);
  }

  @Post('grounds/:groundId/blocks')
  @ApiOperation({ summary: 'Block slots for maintenance, holidays, or private events' })
  @ApiResponse({ status: 201, description: 'Slots blocked' })
  async blockGroundSlots(
    @Param('groundId') groundId: string,
    @Body() dto: BlockSlotsDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.groundService.blockGroundSlots(groundId, dto, userId, ip, userAgent);
  }

  @Delete('grounds/:groundId/blocks/:blockId')
  @ApiOperation({ summary: 'Unblock slots by block ID' })
  @ApiResponse({ status: 200, description: 'Slots unblocked' })
  async unblockGroundSlots(
    @Param('groundId') groundId: string,
    @Param('blockId') blockId: string,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.groundService.unblockGroundSlots(groundId, blockId, userId, ip, userAgent);
  }
}
