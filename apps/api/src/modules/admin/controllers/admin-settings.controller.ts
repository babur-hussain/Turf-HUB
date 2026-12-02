import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Ip, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ALL_SPORTS_META, UserRole } from '@turfhub/shared';
import { defaultPackRegistry } from '@turfhub/scoring-engine';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AdminSettingsService } from '../services/admin-settings.service';
import { UpdateAdminSettingsDto } from '../dto/admin-settings.dto';

@ApiTags('Admin Settings')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settingsService: AdminSettingsService) {}

  private getRegisteredPacksMeta() {
    const labelMap = new Map(ALL_SPORTS_META.map(m => [m.id as string, m.labels.en]));
    return defaultPackRegistry.list().map(item => {
      const pack = defaultPackRegistry.get(item.sportId);
      return {
        sportId: item.sportId,
        packVersion: item.packVersion,
        displayName:
          labelMap.get(item.sportId) ||
          (item.sportId === 'CUSTOM_POINTS' ? 'Custom Points / Presets' : item.sportId),
        supportedDepths: pack.supportedDepths || ['QUICK', 'STANDARD', 'DETAILED'],
        defaultDepth: pack.defaultDepth || 'STANDARD',
      };
    });
  }

  @Get()
  @ApiOperation({ summary: 'Get platform configuration settings including scoring.enabledPacks' })
  async getSettings() {
    const settings = await this.settingsService.getSettings();
    return {
      settings,
      registeredPacks: this.getRegisteredPacksMeta(),
    };
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Update platform configuration settings with cache invalidation and audit log',
  })
  async updateSettings(
    @Body() dto: UpdateAdminSettingsDto,
    @CurrentUser('userId') adminId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const settings = await this.settingsService.updateSettings(dto, adminId, {
      ip,
      userAgent,
    });
    return {
      settings,
      registeredPacks: this.getRegisteredPacksMeta(),
    };
  }
}
