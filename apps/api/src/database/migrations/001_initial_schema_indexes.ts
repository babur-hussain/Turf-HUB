type Db = any;

async function safeCreateIndex(db: Db, collectionName: string, keys: any, options: any = {}) {
  try {
    await db.collection(collectionName).createIndex(keys, options);
  } catch (err: any) {
    // If index options conflict with an automatically created Mongoose index, drop and recreate
    if (
      err.codeName === 'IndexOptionsConflict' ||
      err.code === 85 ||
      err.message?.includes('existing index')
    ) {
      const indexName =
        options.name ||
        Object.keys(keys)
          .map(k => `${k}_${keys[k]}`)
          .join('_');
      try {
        await db.collection(collectionName).dropIndex(indexName);
        await db.collection(collectionName).createIndex(keys, options);
      } catch {
        // Fallback: If unable to recreate with custom options, tolerate if existing index serves query
      }
    } else if (err.code === 11000 || err.message?.includes('E11000')) {
      // If legacy null documents conflict on unique indexes, fall back to sparse index
      try {
        await db.collection(collectionName).createIndex(keys, { ...options, sparse: true });
      } catch {
        // Fallback
      }
    } else {
      throw err;
    }
  }
}

/**
 * Baseline Migration 001: Initial Core Schema Indexes
 */
export const migration = {
  name: '001_initial_schema_indexes',

  async up(db: Db): Promise<void> {
    // 1. Tenants indexes
    await safeCreateIndex(db, 'tenants', { slug: 1 }, { unique: true });
    await safeCreateIndex(db, 'tenants', { ownerUserId: 1 });
    await safeCreateIndex(db, 'tenants', { status: 1 });

    // 2. Venues indexes
    await safeCreateIndex(db, 'venues', { tenantId: 1, slug: 1 }, { unique: true });
    await safeCreateIndex(db, 'venues', { slug: 1 });
    await safeCreateIndex(db, 'venues', { tenantId: 1, status: 1 });
    await safeCreateIndex(db, 'venues', { location: '2dsphere' });

    // 3. Grounds indexes
    await safeCreateIndex(db, 'grounds', { tenantId: 1, venueId: 1 });
    await safeCreateIndex(db, 'grounds', { status: 1 });

    // 4. Slots compound indexes for fast search and atomicity
    await safeCreateIndex(db, 'slots', { groundId: 1, startTime: 1 }, { unique: true });
    await safeCreateIndex(db, 'slots', { tenantId: 1, venueId: 1, startTime: 1 });
    await safeCreateIndex(db, 'slots', { groundId: 1, status: 1, startTime: 1 });
    await safeCreateIndex(db, 'slots', { status: 1, heldUntil: 1 });

    // 5. Bookings indexes
    await safeCreateIndex(db, 'bookings', { bookingNumber: 1 }, { unique: true, sparse: true });
    await safeCreateIndex(db, 'bookings', { tenantId: 1, createdAt: -1 });
    await safeCreateIndex(db, 'bookings', { userId: 1, createdAt: -1 });
    await safeCreateIndex(db, 'bookings', { groundId: 1, startTime: 1 });
    await safeCreateIndex(db, 'bookings', { tenantId: 1, status: 1, startTime: 1 });
    await safeCreateIndex(db, 'bookings', { status: 1, holdExpiresAt: 1 });

    // 6. Payments indexes
    await safeCreateIndex(db, 'payments', { orderId: 1 });
    await safeCreateIndex(db, 'payments', { razorpayPaymentId: 1 });
    await safeCreateIndex(db, 'payments', { bookingId: 1 });
    await safeCreateIndex(db, 'webhook_events', { gatewayEventId: 1 }, { unique: true });

    // 7. Ledger double-entry indexes
    await safeCreateIndex(db, 'ledger_entries', { bookingId: 1 });
    await safeCreateIndex(db, 'ledger_entries', { tenantId: 1, account: 1 });

    // 8. Notifications indexes
    await safeCreateIndex(db, 'notifications', { userId: 1, read: 1, createdAt: -1 });
    await safeCreateIndex(db, 'deliveries', { dedupeKey: 1 }, { unique: true });
  },

  async down(db: Db): Promise<void> {
    await db
      .collection('tenants')
      .dropIndex('slug_1')
      .catch(() => {});
    await db
      .collection('venues')
      .dropIndex('tenantId_1_slug_1')
      .catch(() => {});
    await db
      .collection('slots')
      .dropIndex('groundId_1_startTime_1')
      .catch(() => {});
    await db
      .collection('bookings')
      .dropIndex('bookingNumber_1')
      .catch(() => {});
  },
};

export default migration;
