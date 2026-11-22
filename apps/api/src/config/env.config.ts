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

  FIREBASE_PROJECT_ID: z.string().default('turfhub-dev'),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_BASE64: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_PATH: z.string().optional(),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  FIREBASE_CHECK_REVOKED: z
    .preprocess(val => (val === 'true' || val === true ? true : val === 'false' || val === false ? false : undefined), z.boolean())
    .default(false),

  APP_CHECK_ENFORCE: z
    .preprocess(val => (val === 'true' || val === true ? true : val === 'false' || val === false ? false : undefined), z.boolean())
    .default(false),

  ACCOUNT_DELETION_RETENTION_DAYS: z.coerce.number().default(30),

  THROTTLE_TTL: z.coerce.number().default(60000),
  THROTTLE_LIMIT: z.coerce.number().default(100),

  DEFAULT_COMMISSION_BPS: z.coerce.number().default(250),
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
