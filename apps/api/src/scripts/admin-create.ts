import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { UserRole, UserStatus } from '@turfhub/shared';

// Parse .env
function loadEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

async function run() {
  const args = process.argv.slice(2);
  let phone: string | undefined;
  let email: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--phone' && args[i + 1]) {
      phone = args[i + 1];
      i++;
    } else if (args[i] === '--email' && args[i + 1]) {
      email = args[i + 1];
      i++;
    }
  }

  if (!phone && !email) {
    console.error('Usage: pnpm admin:create --phone +919876543210 (or --email admin@turfhub.in)');
    process.exit(1);
  }

  const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
  const dbName = process.env.MONGO_DB_NAME || 'turfhub';

  console.log(`Connecting to MongoDB (${dbName})...`);
  await mongoose.connect(mongoUri, { dbName });
  const db = mongoose.connection.db!;

  const usersColl = db.collection('users');
  const auditColl = db.collection('audit_logs');

  const filter: Record<string, unknown> = {};
  if (phone) filter.phone = phone;
  if (email) filter.email = email.toLowerCase();

  let user = await usersColl.findOne(filter);

  if (user) {
    const roles: string[] = user.roles || [];
    if (!roles.includes(UserRole.ADMIN)) {
      roles.push(UserRole.ADMIN);
      await usersColl.updateOne(
        { _id: user._id },
        { $set: { roles, status: UserStatus.ACTIVE, updatedAt: new Date() } },
      );
      console.log(`✅ Granted ADMIN role to existing user: ${user.name} (${user.phone || user.email})`);
    } else {
      console.log(`ℹ️ User ${user.name} (${user.phone || user.email}) already has ADMIN role.`);
    }
  } else {
    const newUid = `admin_${Date.now()}`;
    const insertResult = await usersColl.insertOne({
      firebaseUid: newUid,
      phone: phone,
      email: email?.toLowerCase(),
      name: phone ? `Admin ${phone.slice(-4)}` : 'Platform Admin',
      roles: [UserRole.PLAYER, UserRole.ADMIN],
      memberships: [],
      status: UserStatus.ACTIVE,
      fcmTokens: [],
      preferredSports: [],
      lastLoginAt: new Date(),
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    user = await usersColl.findOne({ _id: insertResult.insertedId });
    console.log(`✅ Created new user with ADMIN role: ${user?.name} (${phone || email})`);
  }

  // Record audit log
  await auditColl.insertOne({
    actorId: user!._id,
    action: 'ADMIN_BOOTSTRAP_GRANTED',
    entity: 'User',
    entityId: user!._id.toString(),
    after: { roles: user!.roles },
    ip: '127.0.0.1',
    userAgent: 'CLI admin:create',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  console.log(`🎉 Admin bootstrap completed successfully for user ID: ${user!._id}`);
  await mongoose.disconnect();
}

run().catch(err => {
  console.error('Admin bootstrap failed:', err);
  process.exit(1);
});
