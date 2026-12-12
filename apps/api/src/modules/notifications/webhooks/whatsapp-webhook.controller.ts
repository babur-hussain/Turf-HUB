import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Headers,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import * as crypto from 'crypto';
import { WhatsAppWebhookProcessor } from './whatsapp-webhook.processor';
import { Public } from '../../../common/decorators/public.decorator';

@Throttle({ default: { limit: 300, ttl: 60000 }, burst: { limit: 60, ttl: 10000 } })
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger(WhatsAppWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly processor: WhatsAppWebhookProcessor,
  ) {}

  /**
   * Meta WhatsApp Webhook Handshake Verification.
   */
  @Public()
  @Get()
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const expectedToken = this.config.get<string>('WA_VERIFY_TOKEN');
    if (!expectedToken) {
      this.logger.error('WA_VERIFY_TOKEN is not configured; rejecting WhatsApp webhook handshake.');
      throw new ForbiddenException('Webhook verification token not configured');
    }

    if (mode === 'subscribe' && token === expectedToken) {
      this.logger.log('Meta WhatsApp webhook handshake verified successfully.');
      if (res && typeof (res as any).status === 'function') {
        res.status(HttpStatus.OK);
      }
      return challenge;
    }

    this.logger.warn(
      `WhatsApp webhook handshake verification failed. Mode: ${mode}, Token: ${token}`,
    );
    throw new ForbiddenException('Verification token mismatch');
  }

  /**
   * Realtime Webhook Events Receiver (Signed with X-Hub-Signature-256).
   */
  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Body() body: any,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() req: Request,
  ) {
    const appSecret = this.config.get<string>('WA_APP_SECRET');
    if (!appSecret) {
      if (this.config.get('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production') {
        this.logger.error('WA_APP_SECRET missing in production; rejecting WhatsApp webhook.');
        throw new ForbiddenException('Webhook secret not configured');
      }
      throw new ForbiddenException('WA_APP_SECRET not configured');
    }

    // 1. Verify X-Hub-Signature-256
    const payloadObj = body || (req as any)?.body || {};
    const rawBody = (req as any)?.rawBody || Buffer.from(JSON.stringify(payloadObj));
    const isValid = this.verifySignature(rawBody, signature, appSecret);

    if (!isValid) {
      this.logger.warn('Meta WhatsApp webhook signature mismatch or missing signature.');
      throw new ForbiddenException('Invalid webhook signature');
    }

    // 2. Process payload asynchronously via processor
    this.processor.processPayload(payloadObj).catch(err => {
      this.logger.error(`Error processing WhatsApp webhook payload: ${err.message}`, err.stack);
    });

    return 'EVENT_RECEIVED';
  }

  private verifySignature(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
    secret: string,
  ): boolean {
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
      return false;
    }

    const signature = signatureHeader.substring(7);
    const bodyBuffer = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;

    const expectedHash = crypto.createHmac('sha256', secret).update(bodyBuffer).digest('hex');

    if (signature.length !== expectedHash.length || !/^[a-f0-9]+$/i.test(signature)) {
      return false;
    }

    return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedHash, 'hex'));
  }
}
