import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestDb } from '../test-db.helper';
import { MigrationRunner } from '../../src/database/migration-runner';

describe('Resilience: Versioned Database Migrations & Index Synchronization', () => {
  let connection: any;
  let runner: MigrationRunner;

  beforeAll(async () => {
    connection = await setupTestDb();
    await connection.db.collection('migrations').deleteMany({});
    await connection.db.collection('bookings').deleteMany({ bookingNumber: null });
    await connection.db.collection('slots').deleteMany({ startTime: null });
    runner = new MigrationRunner(connection);
  });

  it('1. Applies baseline migration 001_initial_schema_indexes and writes to migrations collection', async () => {
    const result = await runner.runMigrations();

    expect(result).toBeDefined();
    expect(result.applied.length + result.alreadyApplied.length).toBeGreaterThan(0);

    const migrationsCol = connection.db.collection('migrations');
    const records = await migrationsCol.find().toArray();
    expect(records.length).toBeGreaterThan(0);

    const baseline = records.find((r: any) => r.name === '001_initial_schema_indexes');
    expect(baseline).toBeDefined();
    expect(baseline.status).toBe('APPLIED');
  });

  it('2. Second migration execution recognizes already-applied migrations (idempotent)', async () => {
    const secondResult = await runner.runMigrations();

    expect(secondResult.applied.length).toBe(0);
    expect(secondResult.alreadyApplied).toContain('001_initial_schema_indexes');
  });
});
