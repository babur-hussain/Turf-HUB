import { NotificationCategory, NotificationChannel } from '@turfhub/shared';
import { z } from 'zod';

export interface PushRendered {
  title: string;
  body: string;
  deepLink?: string;
  androidChannelId: string;
  collapseKey?: string;
  data?: Record<string, string>;
}

export interface WhatsAppComponentParameter {
  type: 'text' | 'image' | 'document' | 'video';
  text?: string;
  image?: { link: string };
  document?: { link: string; filename?: string };
}

export interface WhatsAppComponent {
  type: 'header' | 'body' | 'button';
  sub_type?: 'url' | 'quick_reply';
  index?: string;
  parameters: WhatsAppComponentParameter[];
}

export interface WhatsAppRendered {
  templateName: string;
  languageCode: string;
  components: WhatsAppComponent[];
  textFallback: string;
}

export interface SmsRendered {
  dltTemplateId: string;
  text: string;
}

export interface EmailRendered {
  subject: string;
  html: string;
  text: string;
  listUnsubscribe?: string;
}

export interface InboxRendered {
  title: string;
  body: string;
  data?: Record<string, any>;
}

export interface RenderedContent {
  push?: PushRendered;
  whatsapp?: WhatsAppRendered;
  sms?: SmsRendered;
  email?: EmailRendered;
  inbox?: InboxRendered;
}

export interface TemplateDefinition<T = any> {
  key: string;
  category: NotificationCategory;
  schema: z.ZodSchema<T>;
  dltTemplateId: string;
  metaTemplateName: string;
  metaCategory: 'UTILITY' | 'MARKETING';
  render: (channel: NotificationChannel, lang: 'en' | 'hi', data: T) => RenderedContent;
}
