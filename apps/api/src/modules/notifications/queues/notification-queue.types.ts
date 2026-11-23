import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';

export interface ChannelJobPayload {
  deliveryId: string;
  notificationId?: string;
  userId?: string;
  tenantId?: string;
  channel: NotificationChannel;
  recipient: string;
  templateKey: string;
  language: string;
  data: Record<string, any>;
  priority: NotificationPriority;
  category: NotificationCategory;
  dedupeKey: string;
  attempt?: number;
  fallbackAllowed?: boolean;
}
