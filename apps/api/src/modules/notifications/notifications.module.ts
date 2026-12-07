import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Notification, NotificationSchema } from './schemas/notification.schema';
import { Delivery, DeliverySchema } from './schemas/delivery.schema';
import {
  NotificationPreference,
  NotificationPreferenceSchema,
} from './schemas/notification-preference.schema';
import {
  OwnerNotificationSettings,
  OwnerNotificationSettingsSchema,
} from './schemas/owner-notification-settings.schema';
import { WhatsAppTemplate, WhatsAppTemplateSchema } from './schemas/whatsapp-template.schema';
import { EmailSuppression, EmailSuppressionSchema } from './schemas/email-suppression.schema';
import { DevOutbox, DevOutboxSchema } from './schemas/dev-outbox.schema';
import { AdminBroadcast, AdminBroadcastSchema } from './schemas/admin-broadcast.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';
import { MatchFollow, MatchFollowSchema } from '../scoring/schemas/match-follow.schema';
import { AdminSetting, AdminSettingSchema } from '../admin/schemas/admin-settings.schema';

// Providers & Services
import { DevOutboxService } from './providers/dev-outbox.service';
import { FirebasePushProvider, MockPushProvider } from './providers/push.provider';
import { MetaWhatsAppProvider, MockWhatsAppProvider } from './providers/whatsapp.provider';
import { LoomiFlowWhatsAppProvider } from './providers/loomiflow-whatsapp.provider';
import { SesEmailProvider, MockEmailProvider } from './providers/email.provider';
import { Msg91SmsProvider, MockSmsProvider } from './providers/sms.provider';
import { NotificationQueueService } from './queues/notification-queue.service';
import { NotificationConsumerService } from './queues/notification-consumer.service';
import { NotificationRoutingService } from './services/notification-routing.service';
import { AlertService } from './services/alert.service';
import { AdminBroadcastService } from './services/admin-broadcast.service';
import { NotificationService } from './services/notification.service';
import { NotificationJobsService } from './services/notification-jobs.service';
import { AdminNotificationSettingsService } from './services/admin-notification-settings.service';
import { WhatsAppWebhookProcessor } from './webhooks/whatsapp-webhook.processor';
import { LoomiFlowWebhookProcessor } from './webhooks/loomiflow-webhook.processor';

// Listeners
import { BookingNotificationListener } from './listeners/booking.listener';
import { TenantNotificationListener } from './listeners/tenant.listener';
import { VenueNotificationListener } from './listeners/venue.listener';
import { PaymentNotificationListener } from './listeners/payment.listener';
import { ScoringNotificationListener } from './listeners/scoring.listener';
import { WaitlistNotificationListener } from './listeners/waitlist.listener';

// Controllers
import { NotificationsController } from './controllers/notifications.controller';
import { PreferencesController } from './controllers/preferences.controller';
import { AdminNotificationsController } from './controllers/admin-notifications.controller';
import { DevOutboxController } from './controllers/dev-outbox.controller';
import { WhatsAppWebhookController } from './webhooks/whatsapp-webhook.controller';
import { LoomiFlowWebhookController } from './webhooks/loomiflow-webhook.controller';
import { SesWebhookController } from './webhooks/ses-webhook.controller';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: Delivery.name, schema: DeliverySchema },
      { name: NotificationPreference.name, schema: NotificationPreferenceSchema },
      { name: OwnerNotificationSettings.name, schema: OwnerNotificationSettingsSchema },
      { name: WhatsAppTemplate.name, schema: WhatsAppTemplateSchema },
      { name: EmailSuppression.name, schema: EmailSuppressionSchema },
      { name: DevOutbox.name, schema: DevOutboxSchema },
      { name: AdminBroadcast.name, schema: AdminBroadcastSchema },
      { name: User.name, schema: UserSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Tenant.name, schema: TenantSchema },
      { name: Venue.name, schema: VenueSchema },
      { name: MatchFollow.name, schema: MatchFollowSchema },
      { name: AdminSetting.name, schema: AdminSettingSchema },
    ]),
  ],
  controllers: [
    NotificationsController,
    PreferencesController,
    AdminNotificationsController,
    ...(!isProduction ? [DevOutboxController] : []),
    WhatsAppWebhookController,
    LoomiFlowWebhookController,
    SesWebhookController,
  ],
  providers: [
    DevOutboxService,
    FirebasePushProvider,
    MockPushProvider,
    MetaWhatsAppProvider,
    MockWhatsAppProvider,
    LoomiFlowWhatsAppProvider,
    SesEmailProvider,
    MockEmailProvider,
    Msg91SmsProvider,
    MockSmsProvider,
    NotificationQueueService,
    NotificationConsumerService,
    NotificationRoutingService,
    AlertService,
    AdminBroadcastService,
    AdminNotificationSettingsService,
    NotificationService,
    NotificationJobsService,
    WhatsAppWebhookProcessor,
    LoomiFlowWebhookProcessor,
    BookingNotificationListener,
    TenantNotificationListener,
    VenueNotificationListener,
    PaymentNotificationListener,
    ScoringNotificationListener,
    WaitlistNotificationListener,
  ],
  exports: [
    NotificationService,
    AlertService,
    NotificationJobsService,
    NotificationConsumerService,
    DevOutboxService,
    LoomiFlowWhatsAppProvider,
    MongooseModule,
  ],
})
export class NotificationsModule {}
