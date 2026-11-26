import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { BookingStatus, SlotStatus } from '@turfhub/shared';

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

interface InvariantResult {
  name: string;
  passed: boolean;
  violationsCount: number;
  details?: any;
}

async function runInvariantChecks() {
  console.log('🔍 Starting TurfHub Production Invariant Verification...\n');

  const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
  await mongoose.connect(mongoUri, {
    dbName: process.env.MONGO_DB_NAME || 'turfhub',
    serverSelectionTimeoutMS: 5000,
  });

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('Database connection failed');
  }

  const results: InvariantResult[] = [];

  // 1. Invariant: No overlapping bookings per ground
  console.log('Checking Invariant 1: No overlapping confirmed bookings per ground...');
  const overlappingBookings = await db.collection('bookings').aggregate([
    { $match: { status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED] } } },
    {
      $lookup: {
        from: 'bookings',
        let: { bGround: '$groundId', bStart: '$startTime', bEnd: '$endTime', bId: '$_id' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$groundId', '$$bGround'] },
                  { $ne: ['$_id', '$$bId'] },
                  { $in: ['$status', [BookingStatus.CONFIRMED, BookingStatus.COMPLETED]] },
                  { $lt: ['$startTime', '$$bEnd'] },
                  { $gt: ['$endTime', '$$bStart'] },
                ],
              },
            },
          },
        ],
        as: 'overlaps',
      },
    },
    { $match: { 'overlaps.0': { $exists: true } } },
    { $project: { _id: 1, bookingNumber: 1, groundId: 1, startTime: 1, endTime: 1, overlapsCount: { $size: '$overlaps' } } },
  ]).toArray();

  results.push({
    name: 'No Overlapping Confirmed Bookings Per Ground',
    passed: overlappingBookings.length === 0,
    violationsCount: overlappingBookings.length,
    details: overlappingBookings.slice(0, 5),
  });

  // 2. Invariant: No CONFIRMED online booking without matching captured payment
  console.log('Checking Invariant 2: No confirmed online bookings without captured payment...');
  const unbackedBookings = await db.collection('bookings').aggregate([
    {
      $match: {
        status: BookingStatus.CONFIRMED,
        paymentMode: 'ONLINE',
      },
    },
    {
      $lookup: {
        from: 'payments',
        localField: '_id',
        foreignField: 'bookingId',
        as: 'payments',
      },
    },
    {
      $match: {
        'payments.status': { $ne: 'CAPTURED' },
      },
    },
    { $project: { _id: 1, bookingNumber: 1, totalPaise: 1, createdAt: 1 } },
  ]).toArray();

  results.push({
    name: 'All Confirmed Online Bookings Have Captured Payment',
    passed: unbackedBookings.length === 0,
    violationsCount: unbackedBookings.length,
    details: unbackedBookings.slice(0, 5),
  });

  // 3. Invariant: Every captured online payment has double-entry ledger records
  console.log('Checking Invariant 3: Captured payments have corresponding ledger entries...');
  const missingLedgerPayments = await db.collection('payments').aggregate([
    { $match: { status: 'CAPTURED' } },
    {
      $lookup: {
        from: 'ledger_entries',
        localField: 'bookingId',
        foreignField: 'bookingId',
        as: 'entries',
      },
    },
    { $match: { 'entries.0': { $exists: false } } },
    { $project: { _id: 1, orderId: 1, amountPaise: 1, bookingId: 1 } },
  ]).toArray();

  results.push({
    name: 'All Captured Payments Have Double-Entry Ledger Records',
    passed: missingLedgerPayments.length === 0,
    violationsCount: missingLedgerPayments.length,
    details: missingLedgerPayments.slice(0, 5),
  });

  // 4. Invariant: Double-Entry Ledger Balance (Total Debits == Total Credits per booking)
  console.log('Checking Invariant 4: Double-entry ledger balance per booking...');
  const unbalancedLedgers = await db.collection('ledger_entries').aggregate([
    {
      $group: {
        _id: '$bookingId',
        debitSum: {
          $sum: { $cond: [{ $eq: ['$type', 'DEBIT'] }, '$amountPaise', 0] },
        },
        creditSum: {
          $sum: { $cond: [{ $eq: ['$type', 'CREDIT'] }, '$amountPaise', 0] },
        },
      },
    },
    {
      $match: {
        $expr: { $ne: ['$debitSum', '$creditSum'] },
      },
    },
  ]).toArray();

  results.push({
    name: 'Double-Entry Ledger Invariant (Debits == Credits per transaction)',
    passed: unbalancedLedgers.length === 0,
    violationsCount: unbalancedLedgers.length,
    details: unbalancedLedgers.slice(0, 5),
  });

  // 5. Invariant: No stuck holds older than 5 minutes past expiration
  console.log('Checking Invariant 5: No slots stuck in HELD state past grace period...');
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
  const stuckHolds = await db.collection('slots').find({
    status: SlotStatus.HELD,
    heldUntil: { $lt: fiveMinutesAgo },
  }).toArray();

  results.push({
    name: 'No Stuck Expired Slot Holds',
    passed: stuckHolds.length === 0,
    violationsCount: stuckHolds.length,
    details: stuckHolds.slice(0, 5),
  });

  // 6. Invariant: Booking status matches latest statusHistory entry
  console.log('Checking Invariant 6: Booking status matches latest status history entry...');
  const inconsistentStatuses = await db.collection('bookings').aggregate([
    {
      $project: {
        _id: 1,
        bookingNumber: 1,
        status: 1,
        lastHistory: { $arrayElemAt: ['$statusHistory', -1] },
      },
    },
    {
      $match: {
        $expr: {
          $and: [
            { $ne: ['$lastHistory', null] },
            { $ne: ['$status', '$lastHistory.to'] },
          ],
        },
      },
    },
  ]).toArray();

  results.push({
    name: 'Booking Status Matches Latest Status History Entry',
    passed: inconsistentStatuses.length === 0,
    violationsCount: inconsistentStatuses.length,
    details: inconsistentStatuses.slice(0, 5),
  });

  await mongoose.disconnect();

  console.log('\n================ INVARIANT CHECK SUMMARY ================');
  let hasFailures = false;

  for (const r of results) {
    const icon = r.passed ? '✅ PASS' : '❌ FAIL';
    console.log(`${icon} | ${r.name} (Violations: ${r.violationsCount})`);
    if (!r.passed) {
      hasFailures = true;
      console.error(`   Sample Violations: ${JSON.stringify(r.details, null, 2)}`);
    }
  }
  console.log('=========================================================\n');

  if (hasFailures) {
    console.error('🚨 Invariant checks failed! System integrity violation detected.');
    process.exit(1);
  } else {
    console.log('🎉 All 6 core production invariants verified successfully.');
    process.exit(0);
  }
}

runInvariantChecks().catch((err) => {
  console.error('Fatal error executing invariant checks:', err);
  process.exit(1);
});
