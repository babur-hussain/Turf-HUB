import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { AdminVenueService } from '../src/modules/venues/services/admin-venue.service';
import { VenueRepository } from '../src/modules/venues/repositories/venue.repository';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { VenueStatus } from '@turfhub/shared';
import { TenantSuspendedEvent, TenantUnsuspendedEvent } from '../src/common/events/tenant.events';

describe('Tenant Suspension Venue Reaction & Restore Tests', () => {
  let adminVenueService: AdminVenueService;
  let venueModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;
  const testTenantId = new mongoose.Types.ObjectId().toString();

  beforeAll(async () => {
    await setupTestDb();
    venueModel = mongoose.model(Venue.name, VenueSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    const venueRepo = new VenueRepository(venueModel as any);
    const auditLog = new AuditLogService(auditModel as any);
    const eventEmitter = new EventEmitter2();

    adminVenueService = new AdminVenueService(venueRepo, auditLog, eventEmitter);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('pauses all LIVE venues on tenant suspension and restores ONLY suspension-paused venues on unsuspend', async () => {
    const tenantOid = new mongoose.Types.ObjectId(testTenantId);

    // Venue 1: LIVE -> should be paused by suspension, and restored on unsuspend
    const venue1 = await venueModel.create({
      tenantId: tenantOid,
      name: 'Live Venue 1',
      slug: `live-v1-${Date.now()}`,
      status: VenueStatus.LIVE,
      address: { line1: 'L1', city: 'Bhopal', state: 'MP', pincode: '462001' },
      location: { type: 'Point', coordinates: [77.4126, 23.2599] },
      contact: '+919876543210',
    });

    // Venue 2: PAUSED by owner independently -> should NOT be restored on unsuspend!
    const venue2 = await venueModel.create({
      tenantId: tenantOid,
      name: 'Independently Paused Venue 2',
      slug: `owner-paused-v2-${Date.now()}`,
      status: VenueStatus.PAUSED,
      pausedReason: 'Renovating locker rooms',
      pausedBySuspension: false,
      address: { line1: 'L2', city: 'Bhopal', state: 'MP', pincode: '462001' },
      location: { type: 'Point', coordinates: [77.4126, 23.2599] },
      contact: '+919876543210',
    });

    // 1. Emit tenant.suspended
    await adminVenueService.handleTenantSuspended(
      new TenantSuspendedEvent(testTenantId, 'KYC discrepancy', 'admin1'),
    );

    // Verify Venue 1 is now PAUSED with pausedBySuspension: true
    const v1AfterSuspend = await venueModel.findById(venue1._id, null, { bypassTenantGuard: true });
    expect(v1AfterSuspend?.status).toBe(VenueStatus.PAUSED);
    expect(v1AfterSuspend?.pausedBySuspension).toBe(true);

    // Verify Venue 2 is still PAUSED with pausedBySuspension: false
    const v2AfterSuspend = await venueModel.findById(venue2._id, null, { bypassTenantGuard: true });
    expect(v2AfterSuspend?.status).toBe(VenueStatus.PAUSED);
    expect(v2AfterSuspend?.pausedBySuspension).toBe(false);

    // 2. Emit tenant.unsuspended
    await adminVenueService.handleTenantUnsuspended(
      new TenantUnsuspendedEvent(testTenantId, 'admin1'),
    );

    // Verify Venue 1 is RESTORED to LIVE
    const v1AfterUnsuspend = await venueModel.findById(venue1._id, null, {
      bypassTenantGuard: true,
    });
    expect(v1AfterUnsuspend?.status).toBe(VenueStatus.LIVE);
    expect(v1AfterUnsuspend?.pausedBySuspension).toBe(false);

    // Verify Venue 2 is STILL PAUSED (preserves owner/admin original pause state)
    const v2AfterUnsuspend = await venueModel.findById(venue2._id, null, {
      bypassTenantGuard: true,
    });
    expect(v2AfterUnsuspend?.status).toBe(VenueStatus.PAUSED);
    expect(v2AfterUnsuspend?.pausedReason).toBe('Renovating locker rooms');
  });
});
