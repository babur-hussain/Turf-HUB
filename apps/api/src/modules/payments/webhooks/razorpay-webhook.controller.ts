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
import { Throttle } from '@nestjs/throttler';
import { Model } from 'mongoose';
import { Request } from 'express';
import { Public } from '../../../common/decorators/public.decorator';
import { RazorpayService } from '../razorpay/razorpay.service';
import { RazorpayWebhookProcessor } from './razorpay-webhook.processor';
import { WebhookEvent, WebhookEventDocument } from '../schemas/webhook-event.schema';

@ApiTags('webhooks')
@Public()
@Throttle({ default: { limit: 300, ttl: 60000 }, burst: { limit: 60, ttl: 10000 } })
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

    // 1. Verify HMAC-SHA256 signature (mock bypass only outside production)
    const isMockAllowed =
      this.razorpayService.getMode() === 'mock' && process.env.NODE_ENV !== 'production';
    const isValid =
      isMockAllowed || this.razorpayService.verifyWebhookSignature(rawBody, signature);

    if (!isValid) {
      this.logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestException({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Webhook signature verification failed',
      });
    }

    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const eventId = payload.id || headerEventId || `evt_${payload.created_at}_${payload.event}`;

    // 2. Crash-safe idempotent deduplication:
    // Mark PROCESSING first; only return already_processed when status === 'PROCESSED'.
    // If previous attempt failed or lockedAt is stale (> 60s), reclaim and process retry.
    const staleLockCutoff = new Date(Date.now() - 60000);
    let claimedNewOrRetry = false;
    try {
      await this.webhookEventModel.create({
        gatewayEventId: eventId,
        gateway: 'RAZORPAY',
        eventType: payload.event,
        payload,
        status: 'PROCESSING',
        attempts: 1,
        lockedAt: new Date(),
      });
      claimedNewOrRetry = true;
    } catch (err: any) {
      const mongoCode = err?.code ?? err?.cause?.code;
      if (mongoCode === 11000) {
        const existing = await this.webhookEventModel.findOne({ gatewayEventId: eventId });
        if (existing?.status === 'PROCESSED') {
          this.logger.debug(`Duplicate webhook event '${eventId}' already processed`);
          return { status: 'already_processed', eventId };
        }
        if (
          existing?.status === 'PROCESSING' &&
          existing.lockedAt &&
          new Date(existing.lockedAt) > staleLockCutoff
        ) {
          this.logger.debug(`Webhook event '${eventId}' currently in-flight`);
          return { status: 'in_progress', eventId };
        }
        const reclaimed = await this.webhookEventModel.findOneAndUpdate(
          {
            gatewayEventId: eventId,
            status: { $ne: 'PROCESSED' },
          },
          {
            $set: { status: 'PROCESSING', lockedAt: new Date() },
            $inc: { attempts: 1 },
          },
          { new: true },
        );
        if (!reclaimed) {
          return { status: 'already_processed', eventId };
        }
        claimedNewOrRetry = true;
      } else {
        throw err;
      }
    }

    if (!claimedNewOrRetry) {
      return { status: 'already_processed', eventId };
    }

    // 3. Dispatch to processor; record FAILED on crash/exception so Razorpay retries!
    try {
      await this.webhookProcessor.processEvent(payload);
      await this.webhookEventModel.updateOne(
        { gatewayEventId: eventId },
        {
          $set: { status: 'PROCESSED', processedAt: new Date() },
          $unset: { lastError: '' },
        },
      );
      return { received: true, eventId };
    } catch (procErr: any) {
      this.logger.error(
        `Webhook processing failed for '${eventId}' (${payload.event}): ${procErr.message}`,
      );
      await this.webhookEventModel
        .updateOne(
          { gatewayEventId: eventId },
          { $set: { status: 'FAILED', lastError: procErr.message } },
        )
        .catch(() => {});
      throw procErr;
    }
  }
}
