import { Controller, Get, Delete, Query, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole, NotificationChannel } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { DevOutboxService } from '../providers/dev-outbox.service';

@ApiTags('Dev Outbox')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Throttle({ default: { limit: 30, ttl: 60000 } })
@Controller('dev/outbox')
export class DevOutboxController {
  constructor(private readonly outboxService: DevOutboxService) {}

  @Get()
  @ApiOperation({
    summary: 'View recent mock notifications in dev outbox (disabled in production)',
  })
  async getOutbox(@Query('channel') channel?: NotificationChannel, @Query('limit') limit = 100) {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException('Dev outbox is disabled in production environment');
    }

    return this.outboxService.getRecent(Number(limit), channel);
  }

  @Delete()
  @ApiOperation({ summary: 'Clear dev outbox' })
  async clearOutbox() {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException('Dev outbox is disabled in production environment');
    }

    await this.outboxService.clear();
    return { success: true };
  }
}
