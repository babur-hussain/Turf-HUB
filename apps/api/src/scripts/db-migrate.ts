import mongoose from 'mongoose';
import { MigrationRunner } from '../database/migration-runner';
import { validateEnv } from '../config/env.config';

async function main() {
  const env = validateEnv(process.env);
  console.log(`Connecting to MongoDB: ${env.MONGO_URI}...`);

  const connection = await mongoose.createConnection(env.MONGO_URI, {
    dbName: env.MONGO_DB_NAME,
    serverSelectionTimeoutMS: 5000,
  }).asPromise();

  console.log('Connected to MongoDB. Starting database migrations and index synchronization...');

  const runner = new MigrationRunner(connection);
  const result = await runner.runMigrations();

  console.log('\n=============================================');
  console.log('        TURFHUB DATABASE MIGRATION SUMMARY    ');
  console.log('=============================================');
  console.log(`Already applied: ${result.alreadyApplied.length}`);
  result.alreadyApplied.forEach(m => console.log(`  - [✓] ${m} (cached)`));
  console.log(`Newly applied:   ${result.applied.length}`);
  result.applied.forEach(m => console.log(`  - [★] ${m} (applied)`));
  console.log('=============================================\n');

  await connection.close();
  console.log('Database migrations completed successfully.');
  process.exit(0);
}

main().catch(err => {
  console.error('Fatal migration error:', err);
  process.exit(1);
});
