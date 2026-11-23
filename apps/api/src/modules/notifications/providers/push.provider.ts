import { Injectable, Logger } from '@nestjs/common';
import { PushRendered } from '../templates/template.types';
import { FirebaseAdminService } from '../../../firebase/firebase.module';
import { DevOutboxService } from './dev-outbox.service';
import { NotificationChannel } from '@turfhub/shared';

export interface PushSendResult {
  success: boolean;
  messageId?: string;
  invalidTokens: string[];
  sentCount: number;
}

export interface PushProvider {
  sendPush(
    recipient: { userId: string; tokens: string[] },
    content: PushRendered,
    dedupeKey: string,
  ): Promise<PushSendResult>;
}

@Injectable()
export class FirebasePushProvider implements PushProvider {
  private readonly logger = new Logger(FirebasePushProvider.name);

  constructor(private readonly firebaseService: FirebaseAdminService) {}

  async sendPush(
    recipient: { userId: string; tokens: string[] },
    content: PushRendered,
    dedupeKey: string,
  ): Promise<PushSendResult> {
    const tokens = recipient.tokens;
    if (!tokens || tokens.length === 0) {
      return { success: true, invalidTokens: [], sentCount: 0 };
    }

    if (!this.firebaseService.isReady()) {
      this.logger.warn(
        `Firebase Admin SDK not ready. Skipping live push to ${tokens.length} tokens.`,
      );
      return { success: true, invalidTokens: [], sentCount: 0 };
    }

    const messaging = this.firebaseService.getMessaging();
    const invalidTokens: string[] = [];
    let sentCount = 0;
    let firstMessageId: string | undefined;

    // Chunk tokens into batches of 500 (FCM limit for multicast)
    const chunkSize = 500;
    for (let i = 0; i < tokens.length; i += chunkSize) {
      const chunk = tokens.slice(i, i + chunkSize);
      try {
        const response = await messaging.sendEachForMulticast({
          tokens: chunk,
          notification: {
            title: content.title,
            body: content.body,
          },
          data: {
            ...content.data,
            deepLink: content.deepLink || '',
            androidChannelId: content.androidChannelId,
            collapseKey: content.collapseKey || dedupeKey,
          },
          android: {
            priority: 'high',
            notification: {
              channelId: content.androidChannelId,
              tag: content.collapseKey || dedupeKey,
            },
          },
          apns: {
            headers: {
              'apns-collapse-id': content.collapseKey || dedupeKey,
            },
            payload: {
              aps: {
                sound: 'default',
                category: content.androidChannelId,
              },
            },
          },
        });

        sentCount += response.successCount;
        if (
          !firstMessageId &&
          response.responses &&
          response.responses.length > 0 &&
          response.responses[0]?.messageId
        ) {
          firstMessageId = response.responses[0].messageId;
        }

        response.responses?.forEach((res, idx) => {
          if (!res.success && res.error) {
            const errCode = res.error.code;
            if (
              errCode === 'messaging/registration-token-not-registered' ||
              errCode === 'messaging/invalid-registration-token' ||
              errCode === 'messaging/invalid-argument'
            ) {
              const tok = chunk[idx];
              if (tok) {
                invalidTokens.push(tok);
              }
            }
          }
        });
      } catch (err: any) {
        this.logger.error(`Failed to send multicast push chunk: ${err.message}`, err.stack);
      }
    }

    return {
      success: true,
      messageId: firstMessageId || `fcm_${Date.now()}`,
      invalidTokens,
      sentCount,
    };
  }
}

@Injectable()
export class MockPushProvider implements PushProvider {
  constructor(private readonly outbox: DevOutboxService) {}

  async sendPush(
    recipient: { userId: string; tokens: string[] },
    content: PushRendered,
    dedupeKey: string,
  ): Promise<PushSendResult> {
    await this.outbox.record({
      channel: NotificationChannel.PUSH,
      recipient: recipient.userId,
      templateKey: content.androidChannelId,
      title: content.title,
      body: content.body,
      payload: {
        tokens: recipient.tokens,
        deepLink: content.deepLink,
        data: content.data,
      },
      dedupeKey,
    });

    return {
      success: true,
      messageId: `mock_fcm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      invalidTokens: [],
      sentCount: recipient.tokens.length || 1,
    };
  }
}
