import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { Types } from 'mongoose';
import { LifecycleEventType } from '@turfhub/scoring-engine';
import { runInTenantContext } from '../../../common/tenant/tenant-context';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { UserRepository } from '../../users/repositories/user.repository';
import { UserCacheService } from '../../users/services/user-cache.service';
import { MatchRepository } from '../repositories/match.repository';
import { EventStoreService } from './event-store.service';
import { ScoringArchiveService } from './scoring-archive.service';

function shortPseudonym(matchId: string, userId: string): string {
  const hash = crypto.createHash('sha256').update(`${matchId}:${userId}`).digest('hex');
  return `Player-${hash.slice(0, 4).toUpperCase()}`;
}

@Injectable()
export class UserAnonymizationService {
  private readonly logger = new Logger(UserAnonymizationService.name);

  constructor(
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly matchRepo: MatchRepository,
    private readonly eventStore: EventStoreService,
    private readonly archiveService: ScoringArchiveService,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * Executes irreversible DPDP anonymisation for a user account across User profile and all matches:
   * - Scrubs User PII (`name = Deleted User`, clears phone/email/avatar/tokens).
   * - Appends `PARTICIPANT_ANONYMISED` events on every match where user was linked, turning their
   *   displayName into a deterministic pseudonym (`Player-XXXX`) while leaving match integrity,
   *   scoreboards, and other players untouched.
   */
  async anonymizeUserAcrossPlatform(
    userId: string,
    actorId = 'SYSTEM',
  ): Promise<{ matchesAnonymised: number }> {
    const user = await this.userRepo.findById(userId);
    if (user) {
      await this.userRepo.anonymizeUserPii(userId);
      await this.userCache.invalidate(user.firebaseUid);
    }

    const matches = await this.matchRepo.findMatchesByParticipantUserId(userId);
    let matchesAnonymised = 0;

    for (const match of matches) {
      const matchId = match._id.toString();
      const targets = (match.participants || []).filter(
        p => p.userId?.toString() === userId && !p.anonymised,
      );
      if (targets.length === 0) continue;

      const pseudonym = shortPseudonym(matchId, userId);

      await runInTenantContext(
        { tenantId: match.tenantId.toString(), isSystem: true, userId: actorId },
        async () => {
          for (const t of targets) {
            await this.eventStore.appendEvents(
              matchId,
              actorId,
              [
                {
                  eventId: `dpdp-anon-${userId}-${t.participantId}`,
                  type: LifecycleEventType.PARTICIPANT_ANONYMISED,
                  payload: { participantId: t.participantId, pseudonym },
                },
              ],
              {
                bypassLeaseCheck: true,
                rehydrateIfArchived: (m, session) =>
                  this.archiveService.rehydrateIfArchived(m, session).then(() => undefined),
              },
            );

            await this.matchRepo.updateOne(
              {
                _id: new Types.ObjectId(matchId),
                tenantId: match.tenantId,
                'participants.participantId': t.participantId,
              },
              {
                $set: {
                  'participants.$.displayName': pseudonym,
                  'participants.$.anonymised': true,
                  'participants.$.isGuest': true,
                },
                $unset: {
                  'participants.$.userId': 1,
                  'participants.$.claimCodeHash': 1,
                  'participants.$.claimCodeExpiresAt': 1,
                },
              },
            );
          }
        },
      );

      matchesAnonymised += 1;
    }

    await this.auditLog.record({
      actorId,
      action: 'USER_DPDP_ANONYMISED',
      entity: 'User',
      entityId: userId,
      after: { matchesAnonymised },
    });

    this.logger.log(`Anonymised user ${userId} across ${matchesAnonymised} match(es)`);
    return { matchesAnonymised };
  }
}
