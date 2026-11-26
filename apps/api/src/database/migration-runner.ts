import { Logger } from '@nestjs/common';
import { Connection } from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';

export type Db = any;

export interface MigrationFile {
  name: string;
  up(db: Db): Promise<void>;
  down(db: Db): Promise<void>;
}

export class MigrationRunner {
  private readonly logger = new Logger(MigrationRunner.name);

  constructor(private readonly connection: Connection) {}

  /**
   * Applies all pending migrations in alphabetical order, then syncs Mongoose indexes.
   */
  async runMigrations(): Promise<{ applied: string[]; alreadyApplied: string[] }> {
    const db = this.connection.db;
    if (!db) {
      throw new Error('Database connection not established.');
    }

    const migrationsCol = db.collection('migrations');

    // 1. Fetch executed migration records (only those successfully APPLIED)
    const existingRecords = await migrationsCol.find().toArray();
    const executedNames = new Set(
      existingRecords.filter(r => r.status === 'APPLIED').map(r => r.name),
    );

    // 2. Discover migration files
    const migrationsDir = path.join(__dirname, 'migrations');
    let migrationFiles: string[] = [];

    if (fs.existsSync(migrationsDir)) {
      migrationFiles = fs
        .readdirSync(migrationsDir)
        .filter(f => (f.endsWith('.ts') || f.endsWith('.js')) && !f.endsWith('.d.ts'))
        .sort();
    }

    const applied: string[] = [];
    const alreadyApplied: string[] = [];

    this.logger.log(`Found ${migrationFiles.length} declared migration files.`);

    for (const file of migrationFiles) {
      const migrationName = file.replace(/\.(ts|js)$/, '');

      if (executedNames.has(migrationName)) {
        alreadyApplied.push(migrationName);
        continue;
      }

      this.logger.log(`Applying migration: ${migrationName}...`);
      const startTime = Date.now();

      try {
        const fullPath = path.join(migrationsDir, file);
        const migrationModule = await import(fullPath);
        const migration: MigrationFile =
          migrationModule.default || migrationModule.migration || migrationModule;

        if (typeof migration.up !== 'function') {
          throw new Error(`Migration ${file} must export an 'up' function.`);
        }

        await migration.up(db);

        const durationMs = Date.now() - startTime;
        await migrationsCol.insertOne({
          name: migrationName,
          appliedAt: new Date(),
          durationMs,
          status: 'APPLIED',
        });

        applied.push(migrationName);
        this.logger.log(`✓ Migration ${migrationName} applied successfully (${durationMs}ms)`);
      } catch (err: any) {
        this.logger.error(`✗ Migration ${migrationName} FAILED: ${err.message}`, err.stack);
        await migrationsCol.insertOne({
          name: migrationName,
          appliedAt: new Date(),
          status: 'FAILED',
          error: err.message,
        });
        throw err;
      }
    }

    // 3. Sync indexes on all registered schemas in background
    await this.syncAllIndexes();

    return { applied, alreadyApplied };
  }

  /**
   * Syncs declared Mongoose indexes across all registered models.
   */
  async syncAllIndexes(): Promise<void> {
    this.logger.log('Synchronizing declared Mongoose indexes in background...');
    const modelNames = this.connection.modelNames();

    for (const name of modelNames) {
      try {
        const model = this.connection.model(name);
        await model.syncIndexes({ background: true });
        this.logger.debug(`Indexes synced for model: ${name}`);
      } catch (err: any) {
        this.logger.warn(`Index synchronization warning for model ${name}: ${err.message}`);
      }
    }
    this.logger.log(`Index synchronization completed across ${modelNames.length} models.`);
  }
}
