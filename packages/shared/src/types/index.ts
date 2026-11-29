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

export interface VenueWhatsAppSettings {
  enabled: boolean;
  apiKey?: string;
  apiSecret?: string;
  webhookSecret?: string;
  whatsappNumber?: string;
  apiUrl?: string;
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
