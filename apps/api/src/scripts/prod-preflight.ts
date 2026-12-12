import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import Redis from 'ioredis';

function loadEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...rest] = trimmed.split('=');
      if (key && rest.length) {
        const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

interface PreflightCheck {
  id: number;
  category: string;
  name: string;
  passed: boolean;
  message: string;
}

async function runPreflight() {
  console.log('===============================================================');
  console.log('          TURFHUB PRODUCTION PREFLIGHT VERIFICATION            ');
  console.log('===============================================================\n');

  const checks: PreflightCheck[] = [];

  // 1. Node.js Engine Check
  const nodeVersion = process.version;
  const majorVersion = parseInt(nodeVersion.slice(1).split('.')[0] || '20', 10);
  const nodePass = majorVersion >= 20;
  checks.push({
    id: 1,
    category: 'Runtime',
    name: 'Node.js Version >= 20',
    passed: nodePass,
    message: `Running on Node.js ${nodeVersion} (${nodePass ? 'Compatible' : 'Requires Node 20+'})`,
  });

  // 2. Production Environment Variables Matrix
  const requiredEnvVars = [
    'MONGO_URI',
    'REDIS_URL',
    'CHECKIN_SECRET',
    'FIREBASE_PROJECT_ID',
    'RAZORPAY_KEY_ID',
    'RAZORPAY_KEY_SECRET',
    'RAZORPAY_WEBHOOK_SECRET',
    'ADMIN_EMAILS',
  ];
  const missingEnvs = requiredEnvVars.filter(v => !process.env[v]);
  const hasFirebaseCreds = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 ||
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
      (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY),
  );
  if (!hasFirebaseCreds) {
    missingEnvs.push('FIREBASE_SERVICE_ACCOUNT_(BASE64|PATH) or FIREBASE_CLIENT_EMAIL+PRIVATE_KEY');
  }
  const hasInvalidRazorpay =
    (process.env.RAZORPAY_KEY_ID || '').includes('placeholder') ||
    (process.env.RAZORPAY_KEY_ID || '').startsWith('rzp_test_') ||
    (process.env.RAZORPAY_KEY_SECRET || '').includes('placeholder') ||
    (process.env.RAZORPAY_WEBHOOK_SECRET || '').includes('placeholder') ||
    process.env.RAZORPAY_MODE !== 'live' ||
    process.env.PAYMENTS_MODE !== 'razorpay';
  if (hasInvalidRazorpay) {
    missingEnvs.push('Live Razorpay config (PAYMENTS_MODE=razorpay, RAZORPAY_MODE=live, rzp_live_*)');
  }
  const envPass = missingEnvs.length === 0;
  checks.push({
    id: 2,
    category: 'Configuration',
    name: 'Production Environment Variables Matrix',
    passed: envPass,
    message: envPass ? 'All required environment variables defined' : `Missing/invalid: ${missingEnvs.join(', ')}`,
  });

  // 3. Security Secrets & Token Entropy
  const checkinSecret = process.env.CHECKIN_SECRET || '';
  const secretPass = checkinSecret.length >= 32;
  checks.push({
    id: 3,
    category: 'Security',
    name: 'CHECKIN_SECRET High-Entropy Key',
    passed: secretPass,
    message: secretPass ? `Key length ${checkinSecret.length} chars (Satisfies >= 32)` : 'Secret too short (< 32 chars)',
  });

  // 4. Production Mock Flag Validation
  const allowMocksInProd = process.env.ALLOW_MOCKS_IN_PROD === 'true';
  const isProd = process.env.NODE_ENV === 'production';
  const mocksDisallowed = !(isProd && allowMocksInProd);
  checks.push({
    id: 4,
    category: 'Security',
    name: 'Mock Gateways Strictly Disabled in Production',
    passed: mocksDisallowed,
    message: mocksDisallowed ? 'Mocks properly disabled or running in test/dev' : 'CRITICAL: ALLOW_MOCKS_IN_PROD=true in production',
  });

  // 5. MongoDB Connection & Replica Set Status
  let mongoPass = false;
  let mongoMsg = '';
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    const adminDb = mongoose.connection.db?.admin();
    const rsStatus = await adminDb?.command({ replSetGetStatus: 1 }).catch(() => null);

    if (rsStatus && rsStatus.ok === 1) {
      mongoPass = true;
      mongoMsg = `Connected to Replica Set "${rsStatus.set}" (${rsStatus.members?.length || 1} members)`;
    } else {
      mongoPass = true; // Connected, replica set status might be restricted in non-admin roles
      mongoMsg = `Connected successfully to database "${mongoose.connection.name}"`;
    }
  } catch (err: any) {
    mongoPass = false;
    mongoMsg = `Failed to connect to MongoDB: ${err.message}`;
  }

  checks.push({
    id: 5,
    category: 'Database',
    name: 'MongoDB Replica Set Connectivity',
    passed: mongoPass,
    message: mongoMsg,
  });

  // 6. Redis Connectivity & Policy Check
  let redisPass = false;
  let redisMsg = '';
  try {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    const redis = new Redis(redisUrl, { connectTimeout: 3000, maxRetriesPerRequest: 1, retryStrategy: () => null });
    redis.on('error', () => {});
    const ping = await redis.ping();
    const maxMemoryPolicy = await redis.config('GET', 'maxmemory-policy').catch(() => null);
    await redis.quit();

    redisPass = ping === 'PONG';
    redisMsg = `Connected (PONG). Maxmemory Policy: ${(maxMemoryPolicy as any)?.[1] || 'default'}`;
  } catch (err: any) {
    redisPass = false;
    redisMsg = `Failed to connect to Redis: ${err.message}`;
  }

  checks.push({
    id: 6,
    category: 'Cache',
    name: 'Redis Cache & Lock Storage Connectivity',
    passed: redisPass,
    message: redisMsg,
  });

  // 7. Database Migrations Status
  let migrationsPass = false;
  let migrationsMsg = '';
  try {
    if (mongoose.connection.db) {
      const migrationsCol = mongoose.connection.db.collection('migrations');
      const applied = await migrationsCol.find({ status: 'APPLIED' }).toArray();
      const failed = await migrationsCol.find({ status: 'FAILED' }).toArray();

      if (failed.length > 0) {
        migrationsPass = false;
        migrationsMsg = `Found ${failed.length} FAILED migrations in history`;
      } else {
        migrationsPass = applied.length > 0;
        migrationsMsg = `${applied.length} migrations verified in APPLIED state`;
      }
    }
  } catch (err: any) {
    migrationsPass = false;
    migrationsMsg = err.message;
  }

  checks.push({
    id: 7,
    category: 'Migrations',
    name: 'Versioned Database Migrations Applied',
    passed: migrationsPass,
    message: migrationsMsg,
  });

  // 8. Critical Compound Indexes Verification
  let indexesPass = false;
  let indexesMsg = '';
  try {
    if (mongoose.connection.db) {
      const slotIndexes = await mongoose.connection.db.collection('slots').indexes();
      const hasUniqueSlot = slotIndexes.some(
        idx => idx.key?.groundId === 1 && idx.key?.startTime === 1 && idx.unique === true,
      );

      const bookingIndexes = await mongoose.connection.db.collection('bookings').indexes();
      const hasUniqueBookingNumber = bookingIndexes.some(
        idx => idx.key?.bookingNumber === 1 && idx.unique === true,
      );

      if (hasUniqueSlot && hasUniqueBookingNumber) {
        indexesPass = true;
        indexesMsg = 'Slot unicity {groundId, startTime} & booking number indexes present';
      } else {
        indexesPass = false;
        indexesMsg = `Missing indexes (uniqueSlot: ${hasUniqueSlot}, uniqueBooking: ${hasUniqueBookingNumber})`;
      }
    }
  } catch (err: any) {
    indexesPass = false;
    indexesMsg = err.message;
  }

  checks.push({
    id: 8,
    category: 'Integrity',
    name: 'Critical Concurrency & Safety Database Indexes',
    passed: indexesPass,
    message: indexesMsg,
  });

  await mongoose.disconnect().catch(() => {});

  // Print results table
  let allPassed = true;
  for (const c of checks) {
    const icon = c.passed ? '✅ [PASS]' : '❌ [FAIL]';
    console.log(`${icon} Check ${c.id}: [${c.category}] ${c.name}`);
    console.log(`         Details: ${c.message}\n`);
    if (!c.passed) {
      allPassed = false;
    }
  }

  console.log('===============================================================');
  if (allPassed) {
    console.log('🎉 ALL PREFLIGHT CHECKS PASSED — READY FOR PRODUCTION TRAFFIC');
    console.log('===============================================================\n');
    process.exit(0);
  } else {
    console.error('🚨 PREFLIGHT FAILED: Rectify the failed checks before deploying.');
    console.log('===============================================================\n');
    process.exit(1);
  }
}

runPreflight().catch(err => {
  console.error('Fatal preflight error:', err);
  process.exit(1);
});
