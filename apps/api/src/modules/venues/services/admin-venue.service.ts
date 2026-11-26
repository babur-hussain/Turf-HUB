import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Types } from 'mongoose';
import { VenueStatus } from '@turfhub/shared';
import { VenueRepository } from '../repositories/venue.repository';
import { AuditLogService } from '../../admin/services/audit-log.service';
import {
  VenueApprovedEvent,
  VenueRejectedEvent,
  VenuePausedEvent,
} from '../../../common/events/venue.events';
import { TenantSuspendedEvent, TenantUnsuspendedEvent } from '../../../common/events/tenant.events';

@Injectable()
export class AdminVenueService {
  private readonly logger = new Logger(AdminVenueService.name);

  constructor(
    private readonly venueRepo: VenueRepository,
    private readonly auditLog: AuditLogService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async listVenues(filter: {
    status?: VenueStatus;
    city?: string;
    tenantId?: string;
    limit?: number;
    skip?: number;
  }) {
    return this.venueRepo.adminFindVenues(filter);
  }

  async approveVenue(venueId: string, actorId: string, ip?: string, userAgent?: string) {
    const venue = await this.venueRepo.adminFindById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    if (venue.status !== VenueStatus.PENDING_REVIEW) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Only venues with PENDING_REVIEW status can be approved. Current status: ${venue.status}`,
      });
    }

    const updated = await this.venueRepo.adminUpdateStatus(venueId, VenueStatus.LIVE, {
      pausedReason: undefined,
      pausedBySuspension: false,
    });

    this.eventEmitter.emit(
      'venue.approved',
      new VenueApprovedEvent(venueId, venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString()),
    );

    await this.auditLog.record({
      actorId,
      tenantId: venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString(),
      action: 'VENUE_APPROVED',
      entity: 'Venue',
      entityId: venue.id,
      before: { status: venue.status },
      after: { status: VenueStatus.LIVE },
      ip,
      userAgent,
    });

    return updated;
  }

  async rejectVenue(
    venueId: string,
    reason: string,
    actorId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.venueRepo.adminFindById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException({
        code: 'REJECTION_REASON_REQUIRED',
        message: 'A clear rejection reason must be provided.',
      });
    }

    const updated = await this.venueRepo.adminUpdateStatus(venueId, VenueStatus.REJECTED, {
      pausedReason: reason,
      pausedBySuspension: false,
    });

    this.eventEmitter.emit(
      'venue.rejected',
      new VenueRejectedEvent(venueId, venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString(), reason),
    );

    await this.auditLog.record({
      actorId,
      tenantId: venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString(),
      action: 'VENUE_REJECTED',
      entity: 'Venue',
      entityId: venue.id,
      before: { status: venue.status },
      after: { status: VenueStatus.REJECTED, reason },
      ip,
      userAgent,
    });

    return updated;
  }

  async pauseVenue(
    venueId: string,
    reason?: string,
    actorId = 'admin',
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.venueRepo.adminFindById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    const updated = await this.venueRepo.adminUpdateStatus(venueId, VenueStatus.PAUSED, {
      pausedReason: reason || 'Paused by platform administrator',
      pausedBySuspension: false,
    });

    this.eventEmitter.emit(
      'venue.paused',
      new VenuePausedEvent(venueId, venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString(), reason),
    );

    await this.auditLog.record({
      actorId,
      tenantId: venue.tenantId._id ? venue.tenantId._id.toString() : venue.tenantId.toString(),
      action: 'VENUE_PAUSED',
      entity: 'Venue',
      entityId: venue.id,
      before: { status: venue.status },
      after: { status: VenueStatus.PAUSED, reason },
      ip,
      userAgent,
    });

    return updated;
  }

  /**
   * Consume tenant.suspended: pause all LIVE venues of that tenant,
   * remembering they were paused by suspension.
   */
  @OnEvent('tenant.suspended')
  async handleTenantSuspended(event: TenantSuspendedEvent) {
    this.logger.warn(`Tenant suspended: ${event.tenantId}. Pausing all LIVE venues.`);
    const tenantOid = new Types.ObjectId(event.tenantId);

    const res = await (this.venueRepo as any).model.updateMany(
      {
        tenantId: tenantOid,
        status: VenueStatus.LIVE,
      },
      {
        $set: {
          status: VenueStatus.PAUSED,
          pausedBySuspension: true,
          pausedReason: `Tenant suspended: ${event.reason}`,
        },
      },
      { bypassTenantGuard: true },
    );

    this.logger.log(
      `Paused ${res.modifiedCount} LIVE venue(s) for suspended tenant ${event.tenantId}`,
    );
  }

  /**
   * Consume tenant.unsuspended: restore ONLY venues that were paused by the suspension.
   */
  @OnEvent('tenant.unsuspended')
  async handleTenantUnsuspended(event: TenantUnsuspendedEvent) {
    this.logger.log(`Tenant unsuspended: ${event.tenantId}. Restoring suspension-paused venues.`);
    const tenantOid = new Types.ObjectId(event.tenantId);

    const res = await (this.venueRepo as any).model.updateMany(
      {
        tenantId: tenantOid,
        status: VenueStatus.PAUSED,
        pausedBySuspension: true,
      },
      {
        $set: {
          status: VenueStatus.LIVE,
          pausedBySuspension: false,
        },
        $unset: {
          pausedReason: 1,
        },
      },
      { bypassTenantGuard: true },
    );

    this.logger.log(
      `Restored ${res.modifiedCount} venue(s) to LIVE for unsuspended tenant ${event.tenantId}`,
    );
  }
}
