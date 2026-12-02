import { MigrationFile } from '../migration-runner';

export const migration: MigrationFile = {
  name: '002_consolidate_admin_settings',
  async up(db) {
    const legacyCol = db.collection('platform_settings');
    const adminCol = db.collection('admin_settings');

    await adminCol.createIndex({ key: 1 }, { unique: true, background: true });

    const legacyDoc = await legacyCol.findOne({ key: 'scoring.enabledPacks' });
    const existingGlobal = await adminCol.findOne({ key: 'global' });

    if (legacyDoc && Array.isArray(legacyDoc.value)) {
      const normalized = Array.from(
        new Set(legacyDoc.value.map((v: unknown) => String(v).trim().toUpperCase())),
      );
      if (existingGlobal) {
        if (!Array.isArray(existingGlobal.scoringEnabledPacks)) {
          await adminCol.updateOne(
            { key: 'global' },
            { $set: { scoringEnabledPacks: normalized } },
          );
        }
      } else {
        await adminCol.insertOne({
          key: 'global',
          defaultCommissionBps: 250,
          refundThresholdPaise: 100000,
          transferHoldHours: 24,
          maintenanceMode: false,
          scoringEnabledPacks: normalized,
          updatedBy: legacyDoc.updatedBy,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }

    const legacyCount = await legacyCol.countDocuments().catch(() => 0);
    if (legacyCount >= 0) {
      await legacyCol.drop().catch(() => {});
    }
  },
  async down(db) {
    const adminCol = db.collection('admin_settings');
    const legacyCol = db.collection('platform_settings');
    const globalDoc = await adminCol.findOne({ key: 'global' });
    if (globalDoc && Array.isArray(globalDoc.scoringEnabledPacks)) {
      await legacyCol.updateOne(
        { key: 'scoring.enabledPacks' },
        {
          $set: {
            key: 'scoring.enabledPacks',
            value: globalDoc.scoringEnabledPacks,
            updatedBy: globalDoc.updatedBy,
          },
        },
        { upsert: true },
      );
    }
  },
};

export default migration;
