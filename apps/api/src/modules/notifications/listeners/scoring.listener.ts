import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationPriority } from '@turfhub/shared';
import {
  MatchCompletedDomainEvent,
  MatchResultRevisedDomainEvent,
  ParticipantClaimedDomainEvent,
} from '../../scoring/events/scoring.events';
import { NotificationService } from '../services/notification.service';

@Injectable()
export class ScoringNotificationListener {
  private readonly logger = new Logger(ScoringNotificationListener.name);

  constructor(private readonly notificationService: NotificationService) {}

  @OnEvent('participant.claimed')
  async handleParticipantClaimed(event: ParticipantClaimedDomainEvent): Promise<void> {
    try {
      await this.notificationService.dispatch({
        eventKey: 'scoring.participant.added',
        recipientUserId: event.userId,
        templateKey: 'match_participant_added',
        dedupeKey: `notif_match_claimed_${event.matchId}_${event.userId}`,
        priority: NotificationPriority.NORMAL,
        data: {
          matchId: event.matchId,
          sport: 'Match',
          venueName: 'TurfHub',
        },
      });
    } catch (err) {
      this.logger.warn(
        `Failed dispatching participant.claimed notification: ${(err as Error).message}`,
      );
    }
  }

  @OnEvent('match.completed')
  async handleMatchCompleted(event: MatchCompletedDomainEvent): Promise<void> {
    const summaryText =
      (event.result?.summary as { key?: string } | undefined)?.key || 'Final result recorded';

    for (const userId of event.participantUserIds) {
      try {
        await this.notificationService.dispatch({
          eventKey: 'scoring.match.completed',
          recipientUserId: userId,
          templateKey: 'match_completed_result',
          dedupeKey: `notif_match_done_${event.matchId}_${userId}`,
          priority: NotificationPriority.NORMAL,
          data: {
            matchId: event.matchId,
            sport: event.sport,
            venueName: event.venueName || 'Venue',
            summary: summaryText,
          },
        });
      } catch (err) {
        this.logger.warn(
          `Failed dispatching match.completed notification to ${userId}: ${(err as Error).message}`,
        );
      }
    }
  }

  @OnEvent('match.resultRevised')
  async handleResultRevised(event: MatchResultRevisedDomainEvent): Promise<void> {
    for (const userId of event.participantUserIds) {
      try {
        await this.notificationService.dispatch({
          eventKey: 'scoring.match.resultRevised',
          recipientUserId: userId,
          templateKey: 'match_result_corrected',
          dedupeKey: `notif_match_rev_${event.matchId}_${event.revision}_${userId}`,
          priority: NotificationPriority.CRITICAL,
          data: {
            matchId: event.matchId,
            revision: event.revision,
            reason: event.reason,
          },
        });
      } catch (err) {
        this.logger.warn(
          `Failed dispatching match.resultRevised notification to ${userId}: ${(err as Error).message}`,
        );
      }
    }
  }
}
