import { Injectable, Logger, Optional } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { NotificationPriority } from '@turfhub/shared';
import {
  MatchCompletedDomainEvent,
  MatchMilestoneDomainEvent,
  MatchResultRevisedDomainEvent,
  ParticipantClaimedDomainEvent,
} from '../../scoring/events/scoring.events';
import { MatchFollow, MatchFollowDocument } from '../../scoring/schemas/match-follow.schema';
import { RedisService } from '../../../database/redis.service';
import { NotificationService } from '../services/notification.service';

const MILESTONE_HEADLINES: Record<string, { en: string; hi: string }> = {
  wicket: { en: 'WICKET! Dismissal recorded', hi: 'विकेट! बल्लेबाज़ आउट' },
  fifty: { en: 'FIFTY! Milestone 50 runs', hi: 'अर्धशतक! 50 रन पूरे' },
  century: { en: 'CENTURY! Milestone 100 runs', hi: 'शतक! 100 रन पूरे' },
  hat_trick: { en: 'HAT-TRICK! Three consecutive wickets', hi: 'हैट-ट्रिक! लगातार तीन विकेट' },
  innings_end: { en: 'Innings complete', hi: 'पारी समाप्त' },
  goal: { en: 'GOAL scored!', hi: 'गोल!' },
  set_won: { en: 'SET WON!', hi: 'सेट जीता!' },
  all_out: { en: 'ALL OUT!', hi: 'ऑल आउट!' },
  super_raid: { en: 'SUPER RAID!', hi: 'सुपर रेड!' },
  super_tackle: { en: 'SUPER TACKLE!', hi: 'सुपर टैकल!' },
  boundary_four: { en: 'FOUR! Boundary hit', hi: 'चौका!' },
  boundary_six: { en: 'SIX! Over the boundary', hi: 'छक्का!' },
  three_pointer: { en: 'THREE-POINTER!', hi: 'थ्री-पॉइंटर!' },
  match_point: { en: 'MATCH POINT!', hi: 'मैच पॉइंट!' },
};

const MILESTONE_ONLY_TAGS = new Set([
  'wicket',
  'fifty',
  'century',
  'hat_trick',
  'innings_end',
  'goal',
  'set_won',
  'all_out',
  'super_raid',
  'super_tackle',
  'boundary_six',
  'match_point',
]);

@Injectable()
export class ScoringNotificationListener {
  private readonly logger = new Logger(ScoringNotificationListener.name);
  private readonly MAX_MILESTONES_PER_MATCH_PER_USER = 15;
  private readonly COOLDOWN_SECONDS = 60;

  constructor(
    private readonly notificationService: NotificationService,
    @Optional()
    @InjectModel(MatchFollow.name)
    private readonly followModel?: Model<MatchFollowDocument>,
    @Optional() private readonly redisService?: RedisService,
  ) {}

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

  @OnEvent('match.milestone')
  async handleMatchMilestone(event: MatchMilestoneDomainEvent): Promise<void> {
    if (!this.followModel || !Types.ObjectId.isValid(event.matchId)) return;

    const milestoneTag = String(event.data?.milestone || '').toLowerCase();
    const isMajorMilestone = MILESTONE_ONLY_TAGS.has(milestoneTag);
    const headline = MILESTONE_HEADLINES[milestoneTag] || {
      en: `${event.sport} highlight`,
      hi: `${event.sport} अपडेट`,
    };

    try {
      const followers = await this.followModel
        .find({
          matchId: new Types.ObjectId(event.matchId),
          muted: { $ne: true },
          granularity: { $in: isMajorMilestone ? ['ALL_EVENTS', 'MILESTONES'] : ['ALL_EVENTS'] },
        })
        .lean()
        .exec();

      for (const f of followers) {
        const userId = f.userId.toString();

        // Throttle per (user, match): minimum 60s between live pushes, max 15/match
        if (this.redisService) {
          const coolKey = `notif:ms:cool:${userId}:${event.matchId}`;
          const alreadyCooling = await this.redisService.get(coolKey);
          if (alreadyCooling) continue;

          const countKey = `notif:ms:cnt:${userId}:${event.matchId}`;
          const sentCount = Number((await this.redisService.get(countKey)) || 0);
          if (sentCount >= this.MAX_MILESTONES_PER_MATCH_PER_USER) continue;

          await this.redisService.set(coolKey, '1', this.COOLDOWN_SECONDS);
          await this.redisService.set(countKey, String(sentCount + 1), 6 * 3600);
        }

        await this.notificationService.dispatch({
          eventKey: 'scoring.match.milestone',
          recipientUserId: userId,
          templateKey: 'match_milestone_push',
          dedupeKey: `notif_ms_${event.matchId}_${event.seq}_${userId}`,
          priority: NotificationPriority.NORMAL,
          data: {
            matchId: event.matchId,
            sport: event.sport,
            headlineEn: headline.en,
            headlineHi: headline.hi,
            scoreText: typeof event.data?.scoreText === 'string' ? event.data.scoreText : undefined,
          },
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed dispatching match.milestone notification: ${(err as Error).message}`,
      );
    }
  }

  @OnEvent('match.completed')
  async handleMatchCompleted(event: MatchCompletedDomainEvent): Promise<void> {
    const summaryText =
      (event.result?.summary as { key?: string } | undefined)?.key || 'Final result recorded';

    const recipientSet = new Set<string>(event.participantUserIds);
    if (this.followModel && Types.ObjectId.isValid(event.matchId)) {
      const followers = await this.followModel
        .find({ matchId: new Types.ObjectId(event.matchId), muted: { $ne: true } })
        .select('userId')
        .lean()
        .exec();
      for (const f of followers) {
        recipientSet.add(f.userId.toString());
      }
    }

    for (const userId of recipientSet) {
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
