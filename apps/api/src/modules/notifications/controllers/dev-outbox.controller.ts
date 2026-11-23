import { Controller, Get, Delete, Query, NotFoundException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DevOutboxService } from '../providers/dev-outbox.service';
import { Public } from '../../../common/decorators/public.decorator';
import { NotificationChannel } from '@turfhub/shared';

@ApiTags('Dev Outbox')
@Controller('dev/outbox')
export class DevOutboxController {
  constructor(private readonly outboxService: DevOutboxService) {}

  @Public()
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

  @Public()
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
