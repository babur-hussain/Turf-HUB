import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Observable } from 'rxjs';
import { TenantPermission, UserRole } from '@turfhub/shared';
import { Public } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireTenant } from '../../../common/decorators/tenant.decorator';
import { RequireTenantPermission } from '../../../common/decorators/permission.decorator';
import { TenantPermissionGuard } from '../../../common/guards/tenant-permission.guard';
import { DeviceAuthGuard } from '../guards/device-auth.guard';
import { TvDisplayService } from '../services/tv-display.service';
import { ClaimTvPairingDto, TvPairStatusQueryDto, UpdateTvDisplayDto } from '../dto/tv-display.dto';

@ApiTags('TV Displays & Pairing')
@Controller()
export class TvDisplayController {
  constructor(private readonly tvService: TvDisplayService) {}

  @Public()
  @Post('tv/pair/start')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Initiate 10-minute Clubhouse TV pairing session' })
  async startPairing() {
    return this.tvService.startPairingSession();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Get('tv/pair/status')
  @ApiOperation({
    summary: 'Poll pairing claim status (returns one-time device token when claimed)',
  })
  async pairStatus(@Query() query: TvPairStatusQueryDto) {
    return this.tvService.getPairingStatus(query.code, query.secret);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get('tv/display/bootstrap')
  @ApiOperation({
    summary: 'Paired Clubhouse TV bootstrap payload (config + active match + idle board)',
  })
  async displayBootstrap(@Req() req: any) {
    return this.tvService.getDisplayBootstrap(req.tvDisplay);
  }

  @Public()
  @UseGuards(DeviceAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Sse('tv/display/stream')
  @ApiOperation({
    summary: 'Paired Clubhouse TV live SSE stream for score + remote config updates',
  })
  async displayStream(@Req() req: any): Promise<Observable<MessageEvent>> {
    return this.tvService.openDisplayStream(req.tvDisplay);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: false })
  @Post('owner/tv/pair')
  @HttpCode(HttpStatus.CREATED)
  @RequireTenant()
  @Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
  @UseGuards(TenantPermissionGuard)
  @RequireTenantPermission(TenantPermission.DISPLAY_MANAGE)
  @ApiOperation({ summary: 'Claim a TV pairing code onto a venue or ground' })
  async claimPairing(@Body() dto: ClaimTvPairingDto, @Req() req: any) {
    return this.tvService.claimPairingCode(req.user.userId, dto);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: false })
  @Get('owner/tv/displays')
  @RequireTenant()
  @Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
  @UseGuards(TenantPermissionGuard)
  @RequireTenantPermission(TenantPermission.DISPLAY_MANAGE)
  @ApiOperation({ summary: 'List active Clubhouse TV displays for tenant' })
  async listDisplays(@Query('venueId') venueId?: string) {
    return this.tvService.listDisplays(venueId);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: false })
  @Patch('owner/tv/displays/:id')
  @RequireTenant()
  @Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
  @UseGuards(TenantPermissionGuard)
  @RequireTenantPermission(TenantPermission.DISPLAY_MANAGE)
  @ApiOperation({ summary: 'Update Clubhouse TV mode, pinned match, theme, or language' })
  async updateDisplay(@Param('id') id: string, @Body() dto: UpdateTvDisplayDto) {
    return this.tvService.updateDisplay(id, dto);
  }

  @ApiBearerAuth()
  @ApiHeader({ name: 'X-Tenant-Id', required: false })
  @Delete('owner/tv/displays/:id')
  @RequireTenant()
  @Roles(UserRole.OWNER, UserRole.STAFF, UserRole.ADMIN)
  @UseGuards(TenantPermissionGuard)
  @RequireTenantPermission(TenantPermission.DISPLAY_MANAGE)
  @ApiOperation({ summary: 'Revoke a paired Clubhouse TV display immediately' })
  async revokeDisplay(@Param('id') id: string) {
    return this.tvService.revokeDisplay(id);
  }
}
