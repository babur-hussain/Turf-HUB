import { BookingStatus, PaymentStatus, SportType, UserRole } from '../constants';

export interface BaseEntity {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TenantOwnedEntity extends BaseEntity {
  tenantId: string;
}

export interface User extends BaseEntity {
  phone: string;
  email?: string;
  fullName: string;
  role: UserRole;
  tenantId?: string;
}

export interface Tenant extends BaseEntity {
  name: string;
  slug: string;
  ownerId: string;
  commissionBps: number;
  razorpayAccountId?: string;
  isKycVerified: boolean;
  isActive: boolean;
}

export interface WhatsAppAutomationSettings {
  notifyHostOnBooking: boolean;
  hostTemplateName?: string;
  includeQrPassLink: boolean;
  includeDirectionsLink: boolean;

  notifyAdminOnBooking: boolean;
  adminNotificationPhones: string[];
  adminTemplateName?: string;

  notifyPlayersOnBooking: boolean;
  playerTemplateName?: string;

  sendPreMatchReminder: boolean;
  preMatchReminderMinutes: number; // 30, 60, 120, 240 minutes before match
  reminderTemplateName?: string;

  sendPostMatchReview: boolean;
  reviewTemplateName?: string;

  notifyOnCancellation: boolean;
  cancellationTemplateName?: string;
}

export interface WhatsAppTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  text?: string;
  example?: any;
  buttons?: Array<{
    type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE';
    text: string;
    url?: string;
    phone_number?: string;
  }>;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  language: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'PAUSED' | 'PRE_APPROVED';
  components: WhatsAppTemplateComponent[];
  qualityScore?: string;
  rejectedReason?: string;
  isPreApproved?: boolean;
  isSyncedWithLoomiFlow?: boolean;
  syncedAt?: string;
  description?: string;
  sampleVariables?: Record<string, string>;
  createdAt?: string;
  updatedAt?: string;
}

export interface VenueWhatsAppSettings {
  enabled: boolean;
  apiKey?: string;
  apiSecret?: string;
  webhookSecret?: string;
  whatsappNumber?: string;
  apiUrl?: string;
  preferDirectMessage?: boolean;
  automation?: WhatsAppAutomationSettings;
  customTemplates?: WhatsAppTemplate[];
}

export interface Venue extends TenantOwnedEntity {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  sports: SportType[];
  isActive: boolean;
  whatsappSettings?: VenueWhatsAppSettings;
}

export interface Court extends TenantOwnedEntity {
  venueId: string;
  name: string;
  sport: SportType;
  isActive: boolean;
}

export interface Booking extends TenantOwnedEntity {
  venueId: string;
  courtId: string;
  userId: string;
  slotStartTime: Date;
  slotEndTime: Date;
  status: BookingStatus;
  amountPaise: number;
  platformFeePaise: number;
  settlementPaise: number;
  idempotencyKey: string;
}

export interface Payment extends TenantOwnedEntity {
  bookingId: string;
  userId: string;
  amountPaise: number;
  currency: 'INR';
  status: PaymentStatus;
  gateway: 'RAZORPAY';
  gatewayOrderId: string;
  gatewayPaymentId?: string;
}
