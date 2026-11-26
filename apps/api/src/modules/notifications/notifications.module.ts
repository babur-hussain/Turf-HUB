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
import { User, UserSchema } from '../users/schemas/user.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';

// Providers & Services
import { DevOutboxService } from './providers/dev-outbox.service';
import { FirebasePushProvider, MockPushProvider } from './providers/push.provider';
import { MetaWhatsAppProvider, MockWhatsAppProvider } from './providers/whatsapp.provider';
import { SesEmailProvider, MockEmailProvider } from './providers/email.provider';
import { Msg91SmsProvider, MockSmsProvider } from './providers/sms.provider';
import { NotificationQueueService } from './queues/notification-queue.service';
import { NotificationConsumerService } from './queues/notification-consumer.service';
import { NotificationRoutingService } from './services/notification-routing.service';
import { AlertService } from './services/alert.service';
import { NotificationService } from './services/notification.service';
import { NotificationJobsService } from './services/notification-jobs.service';
import { WhatsAppWebhookProcessor } from './webhooks/whatsapp-webhook.processor';

// Listeners
import { BookingNotificationListener } from './listeners/booking.listener';
import { TenantNotificationListener } from './listeners/tenant.listener';
import { VenueNotificationListener } from './listeners/venue.listener';
import { PaymentNotificationListener } from './listeners/payment.listener';

// Controllers
import { NotificationsController } from './controllers/notifications.controller';
import { PreferencesController } from './controllers/preferences.controller';
import { AdminNotificationsController } from './controllers/admin-notifications.controller';
import { DevOutboxController } from './controllers/dev-outbox.controller';
import { WhatsAppWebhookController } from './webhooks/whatsapp-webhook.controller';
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
      { name: User.name, schema: UserSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Tenant.name, schema: TenantSchema },
    ]),
  ],
  controllers: [
    NotificationsController,
    PreferencesController,
    AdminNotificationsController,
    ...(!isProduction ? [DevOutboxController] : []),
    WhatsAppWebhookController,
    SesWebhookController,
  ],
  providers: [
    DevOutboxService,
    FirebasePushProvider,
    MockPushProvider,
    MetaWhatsAppProvider,
    MockWhatsAppProvider,
    SesEmailProvider,
    MockEmailProvider,
    Msg91SmsProvider,
    MockSmsProvider,
    NotificationQueueService,
    NotificationConsumerService,
    NotificationRoutingService,
    AlertService,
    NotificationService,
    NotificationJobsService,
    WhatsAppWebhookProcessor,
    BookingNotificationListener,
    TenantNotificationListener,
    VenueNotificationListener,
    PaymentNotificationListener,
  ],
  exports: [
    NotificationService,
    AlertService,
    NotificationJobsService,
    NotificationConsumerService,
    DevOutboxService,
    MongooseModule,
  ],
})
export class NotificationsModule {}
