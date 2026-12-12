import {
  Controller,
  Post,
  Body,
  Headers,
  Req,
  Param,
  Query,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Throttle } from '@nestjs/throttler';
import { Model } from 'mongoose';
import { Request } from 'express';
import * as crypto from 'crypto';
import { LoomiFlowWebhookProcessor } from './loomiflow-webhook.processor';
import { Public } from '../../../common/decorators/public.decorator';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';

@Throttle({ default: { limit: 300, ttl: 60000 }, burst: { limit: 60, ttl: 10000 } })
@Controller('webhooks/loomiflow')
export class LoomiFlowWebhookController {
  private readonly logger = new Logger(LoomiFlowWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly processor: LoomiFlowWebhookProcessor,
    @InjectModel(Venue.name)
    private readonly venueModel: Model<VenueDocument>,
  ) {}

  /**
   * Venue-Specific Realtime Webhook Receiver from LoomiFlow.
   * Route: POST /webhooks/loomiflow/venues/:venueId
   * Authenticates using that specific turf's configured webhookSecret in LoomiFlow.
   */
  @Public()
  @Post('venues/:venueId')
  @HttpCode(HttpStatus.OK)
  async handleVenueWebhook(
    @Param('venueId') venueId: string,
    @Body() body: any,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Req() req: Request,
  ) {
    const venue = await this.venueModel.findById(venueId, null, {
      bypassTenantGuard: true,
    } as any);

    if (!venue) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: `Venue ${venueId} not found for LoomiFlow webhook`,
      });
    }

    const payloadObj = body || (req as any)?.body || {};
    const rawBody = (req as any)?.rawBody || Buffer.from(JSON.stringify(payloadObj));

    const webhookSecret =
      venue.whatsappSettings?.webhookSecret ||
      this.config.get<string>('LOOMIFLOW_WEBHOOK_SECRET') ||
      process.env.LOOMIFLOW_WEBHOOK_SECRET;

    if (webhookSecret) {
      const isValid = this.verifySignature(rawBody, signature, webhookSecret);
      if (!isValid) {
        this.logger.warn(`LoomiFlow webhook signature mismatch for venue ${venueId}`);
        throw new ForbiddenException('Invalid LoomiFlow webhook signature');
      }
    } else if (
      process.env.NODE_ENV === 'production' ||
      this.config.get('NODE_ENV') === 'production'
    ) {
      this.logger.error(`LoomiFlow webhook secret missing for venue ${venueId} in production.`);
      throw new ForbiddenException('Webhook signature secret required');
    }

    // Process payload asynchronously in context of this venue
    this.processor.processPayload(payloadObj, venue).catch(err => {
      this.logger.error(
        `Error processing LoomiFlow webhook for venue ${venueId}: ${err.message}`,
        err.stack,
      );
    });

    return {
      success: true,
      venueId: venue.id || venue._id,
      event: payloadObj?.event || 'EVENT_RECEIVED',
    };
  }

  /**
   * Global/Fallback Realtime Webhook Receiver from LoomiFlow.
   * Route: POST /webhooks/loomiflow (supports ?venueId=... query param)
   */
  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Body() body: any,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Req() req: Request,
    @Query('venueId') queryVenueId?: string,
  ) {
    const venueId = queryVenueId || body?.venueId;
    let venue: any = null;

    if (venueId) {
      venue = await this.venueModel.findById(venueId, null, {
        bypassTenantGuard: true,
      } as any);
    }

    const webhookSecret =
      venue?.whatsappSettings?.webhookSecret ||
      this.config.get<string>('LOOMIFLOW_WEBHOOK_SECRET') ||
      process.env.LOOMIFLOW_WEBHOOK_SECRET;

    const payloadObj = body || (req as any)?.body || {};
    const rawBody = (req as any)?.rawBody || Buffer.from(JSON.stringify(payloadObj));

    if (webhookSecret) {
      const isValid = this.verifySignature(rawBody, signature, webhookSecret);
      if (!isValid) {
        this.logger.warn('LoomiFlow webhook signature mismatch or missing signature.');
        throw new ForbiddenException('Invalid LoomiFlow webhook signature');
      }
    } else if (
      process.env.NODE_ENV === 'production' ||
      this.config.get('NODE_ENV') === 'production'
    ) {
      this.logger.error(
        'LOOMIFLOW_WEBHOOK_SECRET missing in production; rejecting global webhook.',
      );
      throw new ForbiddenException('Webhook signature secret required');
    } else {
      this.logger.debug(
        'LOOMIFLOW_WEBHOOK_SECRET not configured. Skipping HMAC signature check in dev/test mode.',
      );
    }

    // Process payload asynchronously
    const processPromise = venue
      ? this.processor.processPayload(payloadObj, venue)
      : this.processor.processPayload(payloadObj);

    processPromise.catch(err => {
      this.logger.error(`Error processing LoomiFlow webhook payload: ${err.message}`, err.stack);
    });

    return {
      success: true,
      event: payloadObj?.event || 'EVENT_RECEIVED',
    };
  }

  private verifySignature(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
    secret: string,
  ): boolean {
    if (!signatureHeader) {
      return false;
    }

    const bodyBuffer = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
    const expectedHash = crypto.createHmac('sha256', secret).update(bodyBuffer).digest('hex');

    // Handle signatures with or without 'sha256=' prefix
    const cleanSignature = signatureHeader.replace(/^sha256=/, '');

    if (cleanSignature.length !== expectedHash.length || !/^[a-f0-9]+$/i.test(cleanSignature)) {
      return false;
    }

    return crypto.timingSafeEqual(
      Buffer.from(cleanSignature, 'hex'),
      Buffer.from(expectedHash, 'hex'),
    );
  }
}
