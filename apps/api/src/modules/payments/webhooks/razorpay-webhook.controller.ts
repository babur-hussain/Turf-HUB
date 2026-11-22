import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Logger,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { Public } from '../../../common/decorators/public.decorator';
import { RazorpayService } from '../razorpay/razorpay.service';
import { RazorpayWebhookProcessor } from './razorpay-webhook.processor';
import { WebhookEvent, WebhookEventDocument } from '../schemas/webhook-event.schema';

@ApiTags('webhooks')
@Public()
@Controller('webhooks')
export class RazorpayWebhookController {
  private readonly logger = new Logger(RazorpayWebhookController.name);

  constructor(
    private readonly razorpayService: RazorpayService,
    private readonly webhookProcessor: RazorpayWebhookProcessor,
    @InjectModel(WebhookEvent.name)
    private readonly webhookEventModel: Model<WebhookEventDocument>,
  ) {}

  @Post('razorpay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Razorpay webhook receiver',
    description:
      'Verifies HMAC signature, deduplicates via gatewayEventId, and processes lifecycle events asynchronously.',
  })
  @ApiResponse({ status: 200, description: 'Webhook received' })
  async handleRazorpayWebhook(
    @Req() req: Request,
    @Headers('x-razorpay-signature') signature: string,
    @Headers('x-razorpay-event-id') headerEventId?: string,
  ) {
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    // 1. Verify HMAC-SHA256 signature
    // In mock mode without secret, allow mock signature
    const isValid =
      this.razorpayService.getMode() === 'mock' ||
      this.razorpayService.verifyWebhookSignature(rawBody, signature);

    if (!isValid) {
      this.logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Webhook signature verification failed',
      });
    }

    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const eventId = payload.id || headerEventId || `evt_${payload.created_at}_${payload.event}`;

    // 2. Deduplicate using webhook_events collection (unique gatewayEventId index)
    try {
      await this.webhookEventModel.create({
        gatewayEventId: eventId,
        gateway: 'RAZORPAY',
        eventType: payload.event,
        payload,
        processedAt: new Date(),
      });
    } catch (err: any) {
      if (err.code === 11000) {
        this.logger.debug(`Duplicate webhook event '${eventId}' discarded`);
        return { status: 'already_processed', eventId };
      }
      throw err;
    }

    // 3. Dispatch to processor
    await this.webhookProcessor.processEvent(payload);

    return { received: true, eventId };
  }
}
