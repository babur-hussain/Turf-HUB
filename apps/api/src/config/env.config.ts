import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  API_PREFIX: z.string().default('v1'),

  PROCESS_TYPE: z.enum(['api', 'worker', 'all']).default('all'),
  SHUTDOWN_GRACE_SECONDS: z.coerce.number().default(30),

  MONGO_URI: z
    .string()
    .min(1, 'MONGO_URI is required')
    .default('mongodb://localhost:27017/turfhub?replicaSet=rs0'),
  MONGO_DB_NAME: z.string().default('turfhub'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required').default('redis://localhost:6379'),

  // Firebase Admin SDK & Public Web Client Config (for hosted mobile OTP verification)
  FIREBASE_PROJECT_ID: z.string().default('turfhub-dev'),
  FIREBASE_WEB_API_KEY: z.string().optional(),
  FIREBASE_AUTH_DOMAIN: z.string().optional(),
  FIREBASE_WEB_APP_ID: z.string().optional(),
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
  AWS_REGION: z.string().default('ap-southeast-2'),
  AWS_ACCESS_KEY_ID: z.string().optional().default('minioadmin'),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default('minioadmin'),
  S3_BUCKET_KYC: z.string().default('turfhub'),
  S3_BUCKET_PUBLIC: z.string().default('turfhub'),
  S3_BUCKET_DOCUMENTS: z.string().optional(),
  S3_BUCKET_MEDIA: z.string().optional(),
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
  ALLOW_MOCKS_IN_PROD: z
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

  CHECKIN_SECRET: z.string().default('turfhub_dev_secret_at_least_32_characters_long_1234567890'),
  CHECKOUT_TOKEN_SECRET: z.string().optional(),
  ACCOUNT_DELETION_RETENTION_DAYS: z.coerce.number().default(30),
  SLOT_GENERATION_DAYS: z.coerce.number().default(30),
  API_BASE_URL: z.string().optional(),
  FRONTEND_URL: z.string().optional(),

  // Scoring Engine
  SCORING_ENABLED: z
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
  SNAPSHOT_EVERY: z.coerce.number().int().min(1).default(50),
  SCORER_LEASE_SECONDS: z.coerce.number().int().min(10).default(60),
  SCORING_CORRECTION_WINDOW_DAYS: z.coerce.number().int().min(1).default(7),
  SCORING_BOOKING_BUFFER_MINUTES: z.coerce.number().int().min(0).default(60),
  SCORING_ARCHIVE_ENABLED: z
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
  SCORING_ARCHIVE_AFTER_MONTHS: z.coerce.number().int().min(1).default(12),
  SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE: z.coerce.number().int().min(10).default(2500),
  SCORING_SSE_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).default(20),

  // Rate Limiting & HTTP Hardening
  THROTTLE_TTL: z.coerce.number().default(60000),
  THROTTLE_LIMIT: z.coerce.number().default(100),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default(
      'http://localhost:3000,http://localhost:3001,http://localhost:4000,http://localhost:8081,https://server.turfhub.lfvs.in,https://turfhost.lfvs.in,https://turfhost.tech,https://www.turfhost.tech,https://turf-hub-nine.vercel.app,https://turf-hub-k6zf.vercel.app',
    ),

  // Admin Security
  ADMIN_ALLOWED_IPS: z.string().optional(),
  ADMIN_SECRET_HEADER: z.string().optional(),
  ADMIN_REQUIRE_MFA: z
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
  ADMIN_MAKER_CHECKER: z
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

  // Notifications Engine
  NOTIFICATIONS_MODE: z.enum(['live', 'mock']).default('mock'),
  NOTIFICATIONS_MODE_PUSH: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_WHATSAPP: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_SMS: z.enum(['live', 'mock']).optional(),
  NOTIFICATIONS_MODE_EMAIL: z.enum(['live', 'mock']).optional(),

  // Meta WhatsApp Cloud API & LoomiFlow
  WA_PROVIDER: z.enum(['meta', 'loomiflow', 'mock']).optional(),
  WA_PHONE_NUMBER_ID: z.string().optional(),
  WA_BUSINESS_ACCOUNT_ID: z.string().optional(),
  WA_ACCESS_TOKEN: z.string().optional(),
  WA_APP_SECRET: z.string().optional(),
  WA_VERIFY_TOKEN: z.string().optional(),
  WA_API_VERSION: z.string().default('v21.0'),
  WA_FALLBACK_MINUTES: z.coerce.number().default(10),
  LOOMIFLOW_API_URL: z.string().optional(),
  LOOMIFLOW_API_KEY: z.string().optional(),
  LOOMIFLOW_API_SECRET: z.string().optional(),
  LOOMIFLOW_WEBHOOK_SECRET: z.string().optional(),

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
  SES_SNS_TOPIC_ARN: z.string().optional(),
  EMAIL_FROM: z.string().default('notifications@turfhub.in'),
  EMAIL_FROM_NAME: z.string().default('TurfHub'),

  // Admin Access & Alerts
  ADMIN_EMAILS: z.string().default(''),
  ADMIN_ALERT_EMAILS: z.string().default(''),
  ADMIN_ALERT_SLACK_WEBHOOK: z.string().optional(),
  METRICS_SCRAPE_TOKEN: z.string().optional(),

  // Channel Rate Limits (per second) & Hourly Abuse Caps per user
  NOTIF_RATE_LIMIT_PUSH: z.coerce.number().default(100),
  NOTIF_RATE_LIMIT_WHATSAPP: z.coerce.number().default(80),
  NOTIF_RATE_LIMIT_SMS: z.coerce.number().default(50),
  NOTIF_RATE_LIMIT_EMAIL: z.coerce.number().default(50),
  NOTIF_HOURLY_CAP_PER_USER_PUSH: z.coerce.number().default(20),
  NOTIF_HOURLY_CAP_PER_USER_WHATSAPP: z.coerce.number().default(10),
  NOTIF_HOURLY_CAP_PER_USER_SMS: z.coerce.number().default(5),
  NOTIF_HOURLY_CAP_PER_USER_EMAIL: z.coerce.number().default(10),

  // Metrics & Tracing
  PROMETHEUS_METRICS_ENABLED: z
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
  OTEL_TRACES_SAMPLER_ARG: z.string().default('0.1'),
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

  const data = result.data;

  // Strict Production Boot Checks
  if (data.NODE_ENV === 'production') {
    const errors: string[] = [];

    // 1. Mock modes strictly forbidden in production and staging/dev API servers
    const hasMocks =
      data.PAYMENTS_MODE === 'mock' ||
      data.NOTIFICATIONS_MODE === 'mock' ||
      data.RAZORPAY_MODE === 'mock';

    if (hasMocks) {
      errors.push(
        `Mock modes (PAYMENTS_MODE=${data.PAYMENTS_MODE}, NOTIFICATIONS_MODE=${data.NOTIFICATIONS_MODE}, RAZORPAY_MODE=${data.RAZORPAY_MODE}) are strictly forbidden in production.`,
      );
    }

    // 2. CHECKIN_SECRET check
    if (
      !data.CHECKIN_SECRET ||
      data.CHECKIN_SECRET.length < 32 ||
      data.CHECKIN_SECRET.startsWith('turfhub_dev_secret')
    ) {
      errors.push(
        'CHECKIN_SECRET must be at least 32 characters long and cannot use default/example value in production.',
      );
    }

    // 3. CORS check
    if (data.CORS_ALLOWED_ORIGINS && data.CORS_ALLOWED_ORIGINS.includes('*')) {
      errors.push('CORS_ALLOWED_ORIGINS cannot contain wildcard "*" in production.');
    }

    // 4. Live Razorpay enforcement (live mode + live keys required in production)
    if (data.PAYMENTS_MODE !== 'razorpay' || data.RAZORPAY_MODE !== 'live') {
      errors.push(
        `Only live Razorpay payments are permitted in production (PAYMENTS_MODE=${data.PAYMENTS_MODE}, RAZORPAY_MODE=${data.RAZORPAY_MODE}).`,
      );
    }
    if (
      !data.RAZORPAY_KEY_ID ||
      data.RAZORPAY_KEY_ID.includes('placeholder') ||
      data.RAZORPAY_KEY_ID.startsWith('rzp_test_')
    ) {
      errors.push('Valid live RAZORPAY_KEY_ID (rzp_live_*) is required for production payments.');
    }
    if (!data.RAZORPAY_KEY_SECRET || data.RAZORPAY_KEY_SECRET.includes('placeholder')) {
      errors.push('Valid RAZORPAY_KEY_SECRET is required for production payments.');
    }
    if (!data.RAZORPAY_WEBHOOK_SECRET || data.RAZORPAY_WEBHOOK_SECRET.includes('placeholder')) {
      errors.push('Valid RAZORPAY_WEBHOOK_SECRET is required for production payments.');
    }

    if (errors.length > 0) {
      throw new Error(`Production environment boot validation failed:\n - ${errors.join('\n - ')}`);
    }
  }

  return data;
}
