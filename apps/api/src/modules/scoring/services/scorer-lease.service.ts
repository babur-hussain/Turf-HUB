import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MatchRepository } from '../repositories/match.repository';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { getRequiredTenantId } from '../../../common/tenant/tenant-context';

export interface LeaseResult {
  matchId: string;
  holderUserId: string;
  expiresAt: string;
  leaseSeconds: number;
}

@Injectable()
export class ScorerLeaseService {
  private readonly leaseSeconds: number;

  constructor(
    private readonly matchRepo: MatchRepository,
    private readonly configService: ConfigService,
    private readonly auditLog: AuditLogService,
  ) {
    this.leaseSeconds = Number(this.configService.get('SCORER_LEASE_SECONDS')) || 60;
  }

  async claimOrRenew(matchId: string, userId: string): Promise<LeaseResult> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.leaseSeconds * 1000);

    const updated = await this.matchRepo.atomicClaimLease(matchId, userId, expiresAt, now);
    if (updated) {
      return {
        matchId,
        holderUserId: userId,
        expiresAt: expiresAt.toISOString(),
        leaseSeconds: this.leaseSeconds,
      };
    }

    // Distinguish between non-existent match and active lease held by someone else
    const existing = await this.matchRepo.findById(matchId);
    if (!existing) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    throw new ConflictException({
      code: 'SCORER_LEASE_HELD',
      messageKey: 'scoring.errors.scorerLeaseHeld',
      holderUserId: existing.scorerLease?.userId?.toString(),
      expiresAt: existing.scorerLease?.expiresAt?.toISOString(),
    });
  }

  async release(matchId: string, userId: string): Promise<{ released: boolean }> {
    const existing = await this.matchRepo.findById(matchId);
    if (!existing) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    const res = await this.matchRepo.atomicReleaseLease(matchId, userId);
    return { released: Boolean(res) };
  }

  async takeover(
    matchId: string,
    managerUserId: string,
    reason: string,
    ip?: string,
    userAgent?: string,
  ): Promise<{ lease: LeaseResult; previousHolderUserId?: string }> {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestException({
        code: 'TAKEOVER_REASON_REQUIRED',
        messageKey: 'scoring.errors.takeoverReasonRequired',
      });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.leaseSeconds * 1000);

    const { before, after } = await this.matchRepo.forceTakeoverLease(
      matchId,
      managerUserId,
      expiresAt,
    );

    if (!before || !after) {
      throw new NotFoundException({
        code: 'MATCH_NOT_FOUND',
        messageKey: 'scoring.errors.matchNotFound',
      });
    }

    const previousHolderUserId = before.scorerLease?.userId?.toString();
    const tenantId = getRequiredTenantId();

    await this.auditLog.record({
      actorId: managerUserId,
      tenantId,
      action: 'MATCH_SCORER_LEASE_TAKEOVER',
      entity: 'Match',
      entityId: matchId,
      before: { scorerLease: before.scorerLease },
      after: { scorerLease: after.scorerLease, reason },
      ip,
      userAgent,
    });

    return {
      lease: {
        matchId,
        holderUserId: managerUserId,
        expiresAt: expiresAt.toISOString(),
        leaseSeconds: this.leaseSeconds,
      },
      previousHolderUserId:
        previousHolderUserId && previousHolderUserId !== managerUserId
          ? previousHolderUserId
          : undefined,
    };
  }
}
