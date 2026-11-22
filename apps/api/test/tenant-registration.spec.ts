import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { TenantRepository } from '../src/modules/tenants/repositories/tenant.repository';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { User, UserSchema } from '../src/modules/users/schemas/user.schema';
import { UserRepository } from '../src/modules/users/repositories/user.repository';
import { UserCacheService } from '../src/modules/users/services/user-cache.service';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { OwnerTenantService } from '../src/modules/tenants/services/owner-tenant.service';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BusinessType, TenantRole, TenantStatus, UserRole } from '@turfhub/shared';
import { ForbiddenException, ConflictException } from '@nestjs/common';

describe('Tenant Registration & Atomic Rollback', () => {
  let connection: mongoose.Connection;
  let ownerService: OwnerTenantService;
  let tenantModel: mongoose.Model<any>;
  let userModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;
  let userRepo: UserRepository;

  beforeAll(async () => {
    connection = await setupTestDb();
    tenantModel = mongoose.model(Tenant.name, TenantSchema);
    userModel = mongoose.model(User.name, UserSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    const tenantRepo = new TenantRepository(tenantModel as any);
    userRepo = new UserRepository(userModel as any);
    const configService = new ConfigService();
    const userCache = new UserCacheService(configService);
    const auditLogService = new AuditLogService(auditModel as any);
    const eventEmitter = new EventEmitter2();

    ownerService = new OwnerTenantService(
      tenantRepo,
      userRepo,
      userCache,
      auditLogService,
      connection,
      configService,
      eventEmitter,
    );
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('rejects registration if user has no verified phone', async () => {
    const unverifiedUser = await userModel.create({
      firebaseUid: `unverified_${Date.now()}`,
      name: 'Unverified Phone',
      roles: [UserRole.PLAYER],
      memberships: [],
    });

    const dto = {
      businessName: 'No Phone Arena',
      businessType: BusinessType.PROPRIETORSHIP,
      contactPhone: '+919876543210',
      contactEmail: 'nophone@example.com',
      city: 'Mumbai',
      state: 'Maharashtra',
      acceptTerms: true,
      termsVersion: '1.0',
    };

    await expect(ownerService.registerTenant(unverifiedUser.id, dto)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('atomically creates tenant, membership, and role on successful registration', async () => {
    const ownerPhone = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;
    const ownerUser = await userModel.create({
      firebaseUid: `valid_owner_${Date.now()}`,
      phone: ownerPhone,
      name: 'Valid Owner',
      roles: [UserRole.PLAYER],
      memberships: [],
    });

    const dto = {
      businessName: 'Apex Cricket Hub',
      businessType: BusinessType.PRIVATE_LIMITED,
      contactPhone: ownerPhone,
      contactEmail: 'apex@example.com',
      city: 'Bengaluru',
      state: 'Karnataka',
      acceptTerms: true,
      termsVersion: '1.0',
    };

    const result = await ownerService.registerTenant(ownerUser.id, dto, '127.0.0.1', 'Vitest');

    expect(result.id).toBeDefined();
    expect(result.businessName).toBe('Apex Cricket Hub');
    expect(result.status).toBe(TenantStatus.PENDING);

    // Verify User has been upgraded with OWNER role and tenant membership
    const updatedUser = await userRepo.findById(ownerUser.id);
    expect(updatedUser?.roles).toContain(UserRole.OWNER);
    expect(updatedUser?.memberships.some(m => m.tenantId.toString() === result.id)).toBe(true);
    expect(updatedUser?.memberships.find(m => m.tenantId.toString() === result.id)?.role).toBe(
      TenantRole.OWNER,
    );
  });

  it('enforces MAX_TENANTS_PER_USER cap', async () => {
    const cappedPhone = `+9198${Math.floor(10000000 + Math.random() * 90000000)}`;
    const maxUser = await userModel.create({
      firebaseUid: `capped_owner_${Date.now()}`,
      phone: cappedPhone,
      name: 'Capped Owner',
      roles: [UserRole.PLAYER],
      memberships: [],
    });

    const baseDto = {
      businessType: BusinessType.INDIVIDUAL,
      contactPhone: cappedPhone,
      contactEmail: 'cap@example.com',
      city: 'Delhi',
      state: 'Delhi',
      acceptTerms: true,
      termsVersion: '1.0',
    };

    // Register 3 tenants (default limit)
    await ownerService.registerTenant(maxUser.id, { ...baseDto, businessName: 'Venue 1' });
    await ownerService.registerTenant(maxUser.id, { ...baseDto, businessName: 'Venue 2' });
    await ownerService.registerTenant(maxUser.id, { ...baseDto, businessName: 'Venue 3' });

    // 4th registration must be rejected with ConflictException
    await expect(
      ownerService.registerTenant(maxUser.id, { ...baseDto, businessName: 'Venue 4' }),
    ).rejects.toThrow(ConflictException);
  });
});
