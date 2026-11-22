import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { UserRepository } from '../src/modules/users/repositories/user.repository';
import { User, UserSchema } from '../src/modules/users/schemas/user.schema';
import { UserCacheService } from '../src/modules/users/services/user-cache.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { ConfigService } from '@nestjs/config';
import { FirebaseAdminService } from '../src/firebase/firebase.module';
import { UserRole, UserStatus } from '@turfhub/shared';

describe('AuthSession Concurrency & Idempotency', () => {
  let authService: AuthService;
  let userModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;

  beforeAll(async () => {
    await setupTestDb();
    userModel = mongoose.model(User.name, UserSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    const userRepo = new UserRepository(userModel as any);
    const configService = new ConfigService();
    const userCache = new UserCacheService(configService);
    const firebaseAdmin = new FirebaseAdminService(configService);
    const auditLogService = new AuditLogService(auditModel as any);

    authService = new AuthService(userRepo, userCache, firebaseAdmin, auditLogService);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('creates PLAYER role on first login', async () => {
    const testUid = `test_player_${Date.now()}`;
    const testPhone = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;
    const result = await authService.createOrUpdateSession({
      uid: testUid,
      phone_number: testPhone,
      name: 'First Timer',
    });

    expect(result.isNewUser).toBe(true);
    expect(result.roles).toEqual([UserRole.PLAYER]);
    expect(result.status).toBe(UserStatus.ACTIVE);
    expect(result.phoneVerified).toBe(true);
  });

  it('second login updates lastLoginAt without changing roles or creating duplicates', async () => {
    const testUid = `test_player_second_${Date.now()}`;
    const testPhone = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;

    // First login
    const first = await authService.createOrUpdateSession({
      uid: testUid,
      phone_number: testPhone,
      name: 'Existing Player',
    });
    expect(first.isNewUser).toBe(true);

    // Second login
    const second = await authService.createOrUpdateSession({
      uid: testUid,
      phone_number: testPhone,
      name: 'Existing Player',
    });

    expect(second.isNewUser).toBe(false);
    expect(second.id).toBe(first.id);
    expect(second.roles).toEqual([UserRole.PLAYER]);

    const count = await userModel.countDocuments({ firebaseUid: testUid });
    expect(count).toBe(1);
  });

  it('20 concurrent logins for the same new user create exactly 1 document', async () => {
    const concurrentUid = `concurrent_uid_${Date.now()}`;
    const concurrentPhone = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;
    const claims = {
      uid: concurrentUid,
      phone_number: concurrentPhone,
      name: 'Concurrent User',
    };

    const promises = Array.from({ length: 20 }, () => authService.createOrUpdateSession(claims));

    const results = await Promise.all(promises);
    expect(results).toHaveLength(20);

    // All should return the exact same user ID
    const firstId = results[0]!.id;
    for (const r of results) {
      expect(r.id).toBe(firstId);
    }

    // Verify exactly 1 user document in MongoDB
    const docCount = await userModel.countDocuments({ firebaseUid: concurrentUid });
    expect(docCount).toBe(1);
  });
});
