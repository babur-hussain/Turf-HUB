export enum UserRole {
  PLAYER = 'PLAYER',
  OWNER = 'OWNER',
  STAFF = 'STAFF',
  ADMIN = 'ADMIN',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  BLOCKED = 'BLOCKED',
}

export enum TenantRole {
  OWNER = 'OWNER',
  MANAGER = 'MANAGER',
  STAFF = 'STAFF',
}

export enum TenantStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum BusinessType {
  INDIVIDUAL = 'INDIVIDUAL',
  PROPRIETORSHIP = 'PROPRIETORSHIP',
  PARTNERSHIP = 'PARTNERSHIP',
  PRIVATE_LIMITED = 'PRIVATE_LIMITED',
  LLP = 'LLP',
  OTHER = 'OTHER',
}

export enum RazorpayOnboardingStatus {
  NOT_STARTED = 'NOT_STARTED',
  CREATED = 'CREATED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  NEEDS_CLARIFICATION = 'NEEDS_CLARIFICATION',
  ACTIVATED = 'ACTIVATED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum KycDocType {
  PAN_CARD = 'PAN_CARD',
  ID_PROOF = 'ID_PROOF',
  ADDRESS_PROOF = 'ADDRESS_PROOF',
  CANCELLED_CHEQUE = 'CANCELLED_CHEQUE',
  GST_CERT = 'GST_CERT',
  VENUE_PROOF = 'VENUE_PROOF',
}

export enum KycStatus {
  NOT_STARTED = 'NOT_STARTED',
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export enum GatewayFeePolicy {
  OWNER_BEARS = 'OWNER_BEARS',
  PLATFORM_BEARS = 'PLATFORM_BEARS',
}

export enum SettlementMode {
  INSTANT = 'INSTANT',
  AFTER_SLOT = 'AFTER_SLOT',
  T_PLUS_N = 'T_PLUS_N',
}

export enum VenueStatus {
  DRAFT = 'DRAFT',
  PENDING_REVIEW = 'PENDING_REVIEW',
  LIVE = 'LIVE',
  PAUSED = 'PAUSED',
  REJECTED = 'REJECTED',
}

export enum GroundStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  MAINTENANCE = 'MAINTENANCE',
}

export enum DayType {
  WEEKDAY = 'WEEKDAY',
  WEEKEND = 'WEEKEND',
  SPECIFIC_DATES = 'SPECIFIC_DATES',
  ALL = 'ALL',
}

export enum PricingRuleKind {
  BASE = 'BASE',
  DYNAMIC = 'DYNAMIC',
  MANUAL_OVERRIDE = 'MANUAL_OVERRIDE',
}

export enum PricingAdjustmentMode {
  FIXED_PAISE = 'FIXED_PAISE',
  PERCENT_DELTA = 'PERCENT_DELTA',
  FLAT_DELTA = 'FLAT_DELTA',
}

export enum PricingStackMode {
  EXCLUSIVE = 'EXCLUSIVE',
  STACK = 'STACK',
}

export enum OverrideDurationMode {
  PERMANENT = 'PERMANENT',
  TEMPORARY = 'TEMPORARY',
}

export const ALLOWED_GROUND_SLOT_DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240, 360] as const;
export type GroundSlotDurationMinutes = (typeof ALLOWED_GROUND_SLOT_DURATIONS)[number];

export const COMMON_SESSION_DURATIONS = [30, 60, 90, 120, 150, 180, 240] as const;

export enum SlotStatus {
  AVAILABLE = 'AVAILABLE',
  HELD = 'HELD',
  BOOKED = 'BOOKED',
  BLOCKED = 'BLOCKED',
}

export enum BookingSource {
  ONLINE = 'ONLINE',
  WALK_IN = 'WALK_IN',
}

export enum BookingStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
  COMPLETED = 'COMPLETED',
  NO_SHOW = 'NO_SHOW',
  EXPIRED = 'EXPIRED',
}

export enum PaymentGateway {
  RAZORPAY = 'RAZORPAY',
}

export enum PaymentStatus {
  CREATED = 'CREATED',
  AUTHORIZED = 'AUTHORIZED',
  CAPTURED = 'CAPTURED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

export enum TransferStatus {
  PENDING = 'PENDING',
  ON_HOLD = 'ON_HOLD',
  PROCESSED = 'PROCESSED',
  REVERSED = 'REVERSED',
  FAILED = 'FAILED',
}

export enum RefundStatus {
  PENDING = 'PENDING',
  PROCESSED = 'PROCESSED',
  FAILED = 'FAILED',
  BLOCKED_REVERSAL = 'BLOCKED_REVERSAL',
  ACTION_REQUIRED = 'ACTION_REQUIRED',
  CANCELLED = 'CANCELLED',
}

export enum LedgerAccount {
  PLAYER_PAYMENT = 'PLAYER_PAYMENT',
  PLATFORM_FEE = 'PLATFORM_FEE',
  PLATFORM_FEE_GST = 'PLATFORM_FEE_GST',
  GATEWAY_FEE = 'GATEWAY_FEE',
  ROUTE_FEE = 'ROUTE_FEE',
  OWNER_PAYABLE = 'OWNER_PAYABLE',
  OWNER_SETTLED = 'OWNER_SETTLED',
  REFUND = 'REFUND',
  REVERSAL = 'REVERSAL',
  DISPUTE = 'DISPUTE',
  ADJUSTMENT = 'ADJUSTMENT',
}

export enum LedgerEntryType {
  PAYMENT_CAPTURE = 'PAYMENT_CAPTURE',
  PLATFORM_FEE = 'PLATFORM_FEE',
  GATEWAY_FEE = 'GATEWAY_FEE',
  TRANSFER_CREATED = 'TRANSFER_CREATED',
  TRANSFER_SETTLED = 'TRANSFER_SETTLED',
  REFUND = 'REFUND',
  REVERSAL = 'REVERSAL',
  DISPUTE = 'DISPUTE',
  ADJUSTMENT = 'ADJUSTMENT',
}

export enum DisputeStatus {
  CREATED = 'CREATED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  WON = 'WON',
  LOST = 'LOST',
  CLOSED = 'CLOSED',
}

export enum ReconciliationRunType {
  HOURLY_MISSED_HOOKS = 'HOURLY_MISSED_HOOKS',
  NIGHTLY_AUDIT = 'NIGHTLY_AUDIT',
  MANUAL = 'MANUAL',
}

export enum ReconciliationStatus {
  SUCCESS = 'SUCCESS',
  DISCREPANCY_DETECTED = 'DISCREPANCY_DETECTED',
  FAILED = 'FAILED',
}

export enum PlatformFeeGstMode {
  INCLUSIVE = 'INCLUSIVE',
  EXCLUSIVE = 'EXCLUSIVE',
}

export enum InvoiceStatus {
  GENERATED = 'GENERATED',
  VOID = 'VOID',
}

export enum CouponDiscountType {
  FLAT_PAISE = 'FLAT_PAISE',
  PERCENTAGE = 'PERCENTAGE',
}

export enum NotificationChannel {
  INBOX = 'INBOX',
  PUSH = 'PUSH',
  SMS = 'SMS',
  WHATSAPP = 'WHATSAPP',
  EMAIL = 'EMAIL',
}

export enum NotificationStatus {
  QUEUED = 'QUEUED',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

export enum DeliveryStatus {
  QUEUED = 'QUEUED',
  SENDING = 'SENDING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  READ = 'READ',
  FAILED = 'FAILED',
  SUPPRESSED = 'SUPPRESSED',
}

export enum NotificationPriority {
  CRITICAL = 'CRITICAL',
  NORMAL = 'NORMAL',
  LOW = 'LOW',
}

export enum NotificationCategory {
  BOOKINGS = 'BOOKINGS',
  REMINDERS = 'REMINDERS',
  REFUNDS = 'REFUNDS',
  PAYOUTS = 'PAYOUTS',
  DIGESTS = 'DIGESTS',
  PROMOTIONS = 'PROMOTIONS',
}

export enum WhatsAppConsentSource {
  SIGNUP = 'SIGNUP',
  BOOKING = 'BOOKING',
  SETTINGS = 'SETTINGS',
}

export enum WhatsAppTemplateStatus {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PAUSED = 'PAUSED',
  DISABLED = 'DISABLED',
  PENDING = 'PENDING',
}

export enum EmailSuppressionReason {
  BOUNCE = 'BOUNCE',
  COMPLAINT = 'COMPLAINT',
  UNSUBSCRIBE = 'UNSUBSCRIBE',
}

export enum SportType {
  CRICKET = 'CRICKET',
  FOOTBALL = 'FOOTBALL',
  BADMINTON = 'BADMINTON',
  TENNIS = 'TENNIS',
  PADEL = 'PADEL',
  TABLE_TENNIS = 'TABLE_TENNIS',
  PICKLEBALL = 'PICKLEBALL',
  BASKETBALL = 'BASKETBALL',
  VOLLEYBALL = 'VOLLEYBALL',
  KABADDI = 'KABADDI',
  HOCKEY = 'HOCKEY',
}

export interface SportMetaItem {
  id: SportType;
  slug: string;
  labels: {
    en: string;
    hi: string;
  };
  emoji: string;
}

export const ALL_SPORTS_META: ReadonlyArray<SportMetaItem> = [
  { id: SportType.CRICKET, slug: 'cricket', labels: { en: 'Cricket', hi: 'क्रिकेट' }, emoji: '🏏' },
  {
    id: SportType.FOOTBALL,
    slug: 'football',
    labels: { en: 'Football', hi: 'फ़ुटबॉल' },
    emoji: '⚽',
  },
  {
    id: SportType.BADMINTON,
    slug: 'badminton',
    labels: { en: 'Badminton', hi: 'बैडमिंटन' },
    emoji: '🏸',
  },
  { id: SportType.TENNIS, slug: 'tennis', labels: { en: 'Tennis', hi: 'टेनिस' }, emoji: '🎾' },
  { id: SportType.PADEL, slug: 'padel', labels: { en: 'Padel', hi: 'पैडल' }, emoji: '🎾' },
  {
    id: SportType.TABLE_TENNIS,
    slug: 'table-tennis',
    labels: { en: 'Table Tennis', hi: 'टेबल टेनिस' },
    emoji: '🏓',
  },
  {
    id: SportType.PICKLEBALL,
    slug: 'pickleball',
    labels: { en: 'Pickleball', hi: 'पिकलबॉल' },
    emoji: '🥒',
  },
  {
    id: SportType.BASKETBALL,
    slug: 'basketball',
    labels: { en: 'Basketball', hi: 'बास्केटबॉल' },
    emoji: '🏀',
  },
  {
    id: SportType.VOLLEYBALL,
    slug: 'volleyball',
    labels: { en: 'Volleyball', hi: 'वॉलीबॉल' },
    emoji: '🏐',
  },
  { id: SportType.KABADDI, slug: 'kabaddi', labels: { en: 'Kabaddi', hi: 'कबड्डी' }, emoji: '🤼' },
  { id: SportType.HOCKEY, slug: 'hockey', labels: { en: 'Hockey', hi: 'हॉकी' }, emoji: '🏑' },
];

export const VENUE_AMENITIES = [
  'PARKING',
  'CHANGING_ROOMS',
  'WASHROOM',
  'FLOODLIGHTS',
  'DRINKING_WATER',
  'SEATING_STANDS',
  'FIRST_AID',
  'EQUIPMENT_RENTAL',
  'CAFE',
  'WIFI',
  'LOCKERS',
  'SHOWERS',
] as const;

export type VenueAmenity = (typeof VENUE_AMENITIES)[number];

export enum BlockRecurrenceType {
  NONE = 'NONE',
  WEEKLY = 'WEEKLY',
}

export enum CancellationPresetType {
  FLEXIBLE = 'FLEXIBLE',
  MODERATE = 'MODERATE',
  STRICT = 'STRICT',
}

export interface CancellationTierItem {
  hoursBeforeStart: number;
  refundPercent: number;
}

export interface CancellationPresetDef {
  key: CancellationPresetType;
  name: string;
  description: string;
  tiers: CancellationTierItem[];
}

export const CANCELLATION_PRESETS: Record<CancellationPresetType, CancellationPresetDef> = {
  [CancellationPresetType.FLEXIBLE]: {
    key: CancellationPresetType.FLEXIBLE,
    name: 'Flexible',
    description: 'Full refund up to 2 hours before start time.',
    tiers: [{ hoursBeforeStart: 2, refundPercent: 100 }],
  },
  [CancellationPresetType.MODERATE]: {
    key: CancellationPresetType.MODERATE,
    name: 'Moderate',
    description: 'Full refund up to 24 hours before start, 50% refund up to 6 hours before start.',
    tiers: [
      { hoursBeforeStart: 6, refundPercent: 50 },
      { hoursBeforeStart: 24, refundPercent: 100 },
    ],
  },
  [CancellationPresetType.STRICT]: {
    key: CancellationPresetType.STRICT,
    name: 'Strict',
    description: '50% refund up to 24 hours before start, non-refundable within 24 hours.',
    tiers: [{ hoursBeforeStart: 24, refundPercent: 50 }],
  },
};

export interface BookingAddonCatalogItem {
  id: string;
  name: string;
  description: string;
  pricePaise: number;
  icon: string;
}

export const BOOKING_ADDONS_CATALOG: Record<string, BookingAddonCatalogItem> = {
  ball: {
    id: 'ball',
    name: 'Match Ball Rental',
    description: 'Pro tournament match-grade football / cricket ball',
    pricePaise: 10000,
    icon: '⚽',
  },
  bibs: {
    id: 'bibs',
    name: 'Team Bibs Set (10 pcs)',
    description: 'Fresh sanitized bibs (5 Neon Green vs 5 Electric Orange)',
    pricePaise: 15000,
    icon: '🎽',
  },
  water: {
    id: 'water',
    name: 'Chilled Mineral Water (20L)',
    description: 'Fresh sealed dispenser drum with paper cups',
    pricePaise: 10000,
    icon: '💧',
  },
  video: {
    id: 'video',
    name: 'Full HD Match Recording',
    description: 'Elevated wide-angle tripod setup + cloud highlights link',
    pricePaise: 25000,
    icon: '🎥',
  },
  referee: {
    id: 'referee',
    name: 'Certified Referee / Umpire',
    description: 'Official whistle, cards, scorekeeping & fair play management',
    pricePaise: 40000,
    icon: '🏁',
  },
  firstaid: {
    id: 'firstaid',
    name: 'First Aid & Pain Relief Kit',
    description: 'Instant freeze spray, crepe bandages & antiseptic wipes',
    pricePaise: 8000,
    icon: '🩹',
  },
};

export const DEFAULT_COMMISSION_BPS = 250; // 2.50%
export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
