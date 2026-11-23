import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  API_PREFIX: z.string().default('v1'),

  MONGO_URI: z
    .string()
    .min(1, 'MONGO_URI is required')
    .default('mongodb://localhost:27017/turfhub?replicaSet=rs0'),
  MONGO_DB_NAME: z.string().default('turfhub'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required').default('redis://localhost:6379'),

  // Firebase Admin SDK
  FIREBASE_PROJECT_ID: z.string().default('turfhub-dev'),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_BASE64: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  FIREBASE_CHECK_REVOKED: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(false),
  APP_CHECK_ENFORCE: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(false),

  // AWS S3 / MinIO Storage
  AWS_REGION: z.string().default('ap-south-1'),
  AWS_ACCESS_KEY_ID: z.string().optional().default('minioadmin'),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default('minioadmin'),
  S3_BUCKET_KYC: z.string().default('turfhub-kyc'),
  S3_BUCKET_PUBLIC: z.string().default('turfhub-public'),
  S3_ENDPOINT: z.string().optional(),

  // Razorpay Route
  RAZORPAY_KEY_ID: z.string().optional().default('rzp_test_placeholder'),
  RAZORPAY_KEY_SECRET: z.string().optional().default('rzp_secret_placeholder'),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default('rzp_webhook_secret_placeholder'),
  RAZORPAY_WEBHOOK_SECRET_PREVIOUS: z.string().optional(),
  RAZORPAY_MODE: z.enum(['live', 'test', 'mock']).default('mock'),
  PAYMENTS_MODE: z.enum(['mock', 'razorpay']).default('mock'),
  PAYMENTS_ENABLED: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(true),
  ROUTE_FEE_BPS: z.coerce.number().default(25),
  GST_RATE_BPS: z.coerce.number().default(1800),
  PLATFORM_FEE_GST_MODE: z.enum(['INCLUSIVE', 'EXCLUSIVE']).default('INCLUSIVE'),
  PLATFORM_FEE_SAC_CODE: z.string().default('998599'),
  REFUND_FALLBACK_HOURS: z.coerce.number().default(48),
  GATEWAY_FEE_POLICY_DEFAULT: z.enum(['OWNER_BEARS', 'PLATFORM_BEARS']).default('OWNER_BEARS'),

  // Platform & Policies
  DEFAULT_COMMISSION_BPS: z.coerce.number().default(250),
  ALLOW_COMMISSION_OVERRIDE: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(false),
  MAX_TENANTS_PER_USER: z.coerce.number().default(3),
  CURRENT_TERMS_VERSION: z.string().default('1.0'),

  // Venues, Grounds, Pricing & Slots
  MAX_VENUES_PER_TENANT: z.coerce.number().default(20),
  SLOT_WINDOW_DAYS: z.coerce.number().default(60),
  SLOT_RETENTION_DAYS: z.coerce.number().default(90),
  DEFAULT_BOOKING_CUTOFF_MINUTES: z.coerce.number().default(30),
  SLOT_HOLD_SECONDS: z.coerce.number().default(600),
  MAX_DATE_SEARCH_CANDIDATES: z.coerce.number().default(2000),
  MIN_SLOT_PRICE_PAISE: z.coerce.number().default(10000), // 100 INR
  MAX_SLOT_PRICE_PAISE: z.coerce.number().default(5000000), // 50,000 INR
  THUMBNAIL_WIDTH_SM: z.coerce.number().default(400),
  THUMBNAIL_WIDTH_LG: z.coerce.number().default(1200),

  ACCOUNT_DELETION_RETENTION_DAYS: z.coerce.number().default(30),

  // Rate Limiting
  THROTTLE_TTL: z.coerce.number().default(60000),
  THROTTLE_LIMIT: z.coerce.number().default(100),

  // Notifications Engine
  NOTIFICATIONS_MODE: z.enum(['live', 'mock']).default('mock'),
  NOTIFICATIONS_MODE_PUSH: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_WHATSAPP: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_SMS: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_EMAIL: z.enum(['live', 'mock']).optional(),

  // Meta WhatsApp Cloud API
  WA_PHONE_NUMBER_ID: z.string().optional().default('mock_wa_phone_id'),
  WA_BUSINESS_ACCOUNT_ID: z.string().optional().default('mock_waba_id'),
  WA_ACCESS_TOKEN: z.string().optional().default('mock_wa_access_token'),
  WA_APP_SECRET: z.string().optional().default('mock_wa_app_secret'),
  WA_VERIFY_TOKEN: z.string().optional().default('turfhub_wa_verify_token'),
  WA_API_VERSION: z.string().default('v21.0'),
  WA_FALLBACK_MINUTES: z.coerce.number().default(10),

  // SMS
  SMS_ENABLED: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(false),
  SMS_PROVIDER: z.enum(['msg91', 'mock']).default('mock'),
  MSG91_AUTH_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().default('TRFHUB'),
  SMS_FALLBACK_ENABLED: z
    .preprocess(
      val =>
        val === 'true' || val === true
          ? true
          : val === 'false' || val === false
            ? false
            : undefined,
      z.boolean(),
    )
    .default(false),

  // Email (SES)
  SES_REGION: z.string().default('ap-south-1'),
  EMAIL_FROM: z.string().default('notifications@turfhub.in'),
  EMAIL_FROM_NAME: z.string().default('TurfHub'),

  // Admin Alerts
  ADMIN_ALERT_EMAILS: z.string().default('admin@turfhub.in'),
  ADMIN_ALERT_SLACK_WEBHOOK: z.string().optional(),

  // Channel Rate Limits (per second) & Hourly Abuse Caps per user
  NOTIF_RATE_LIMIT_PUSH: z.coerce.number().default(100),
  NOTIF_RATE_LIMIT_WHATSAPP: z.coerce.number().default(80),
  NOTIF_RATE_LIMIT_SMS: z.coerce.number().default(50),
  NOTIF_RATE_LIMIT_EMAIL: z.coerce.number().default(50),
  NOTIF_HOURLY_CAP_PER_USER_PUSH: z.coerce.number().default(20),
  NOTIF_HOURLY_CAP_PER_USER_WHATSAPP: z.coerce.number().default(10),
  NOTIF_HOURLY_CAP_PER_USER_SMS: z.coerce.number().default(5),
  NOTIF_HOURLY_CAP_PER_USER_EMAIL: z.coerce.number().default(10),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const errorDetails = result.error.errors
      .map(err => `${err.path.join('.')}: ${err.message}`)
      .join(', ');
    throw new Error(`Environment validation failed: ${errorDetails}`);
  }
  return result.data;
}
