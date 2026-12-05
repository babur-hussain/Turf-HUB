import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RazorpayService } from './razorpay.service';
import { RazorpayWebhookProcessor } from '../webhooks/razorpay-webhook.processor';

export class SimulateWebhookDto {
  accountId!: string;
  event!: string;
}

@ApiTags('dev')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Throttle({ default: { limit: 20, ttl: 60000 } })
@Controller('dev/razorpay')
export class DevRazorpaySimulationController {
  constructor(
    private readonly razorpayService: RazorpayService,
    private readonly webhookProcessor: RazorpayWebhookProcessor,
    private readonly config: ConfigService,
  ) {}

  @Post('simulate-webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dev-only: Simulate incoming Razorpay webhook event',
    description:
      'Available in mock mode only. Triggers account lifecycle events (e.g. account.activated, account.needs_clarification, account.rejected).',
  })
  @ApiResponse({ status: 200, description: 'Simulated event processed' })
  async simulateWebhook(@Body() dto: SimulateWebhookDto) {
    if (this.config.get('NODE_ENV') === 'production' || this.razorpayService.getMode() !== 'mock') {
      throw new NotFoundException('Dev simulation endpoints are disabled in production');
    }

    if (!dto.accountId || !dto.event) {
      throw new BadRequestException('accountId and event are required');
    }

    const payload = await this.razorpayService.simulateWebhookEvent(dto.accountId, dto.event);
    await this.webhookProcessor.processEvent(payload);

    return {
      success: true,
      simulatedEvent: dto.event,
      accountId: dto.accountId,
      payload,
    };
  }
}
