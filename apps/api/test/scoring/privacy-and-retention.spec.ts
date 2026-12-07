import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import * as crypto from 'crypto';
import {
  BookingStatus,
  KycStatus,
  NotificationChannel,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
  GroundStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';
import { ScoringArchiveService } from '../../src/modules/scoring/services/scoring-archive.service';
import { UserAnonymizationService } from '../../src/modules/scoring/services/user-anonymization.service';
import { UsersService } from '../../src/modules/users/users.service';
import { UserRepository } from '../../src/modules/users/repositories/user.repository';
import { UserCacheService } from '../../src/modules/users/services/user-cache.service';
import { MatchRepository } from '../../src/modules/scoring/repositories/match.repository';
import { MatchEventRepository } from '../../src/modules/scoring/repositories/match-event.repository';
import { ScoringNotificationListener } from '../../src/modules/notifications/listeners/scoring.listener';
import { renderTemplate } from '../../src/modules/notifications/templates/template-registry';
import { DEFAULT_CHANNEL_MATRIX } from '../../src/modules/notifications/services/routing-matrix';
import {
  MatchCompletedDomainEvent,
  MatchResultRevisedDomainEvent,
  ParticipantClaimedDomainEvent,
} from '../../src/modules/scoring/events/scoring.events';

const FORBIDDEN_PUBLIC_KEYS = new Set([
  'phone',
  'customerPhone',
  'email',
  'customerEmail',
  'userId',
  'actorUserId',
  'bookingId',
  'bookingCode',
  'tenantId',
  'claimCodeHash',
  'claimCodeExpiresAt',
  'shareTokenHash',
  'scorerLease',
  'scorers',
  'createdBy',
]);

function scanObjectForForbiddenKeys(obj: unknown, path = '$'): string[] {
  const hits: string[] = [];
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => hits.push(...scanObjectForForbiddenKeys(item, `${path}[${idx}]`)));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN_PUBLIC_KEYS.has(k)) {
        hits.push(`${path}.${k}`);
      }
      hits.push(...scanObjectForForbiddenKeys(v, `${path}.${k}`));
    }
  }
  return hits;
}

describe('Group 7A: Privacy, Minor Masking, Archival/Rehydration, DPDP Anonymisation & Notifications', () => {
  let harness: LocalScoringHarness;
  let tenantId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let groundId: Types.ObjectId;
  let ownerId: Types.ObjectId;
  let playerId: Types.ObjectId;
  let bookingId: Types.ObjectId;

  const TOKEN_OWNER = 'uid-priv-owner';
  const TOKEN_PLAYER = 'uid-priv-player';

  beforeAll(async () => {
    harness = await createLocalScoringHarness({
      SCORING_ARCHIVE_ENABLED: 'true',
      SCORING_ARCHIVE_AFTER_MONTHS: 12,
    });
  }, 30000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.clearDb();
    tenantId = new Types.ObjectId();
    venueId = new Types.ObjectId();
    groundId = new Types.ObjectId();
    ownerId = new Types.ObjectId();
    playerId = new Types.ObjectId();
    bookingId = new Types.ObjectId();

    await harness.models.tenant.create({
      _id: tenantId,
      businessName: 'Privacy Turf',
      slug: 'privacy-turf',
      ownerUserId: ownerId,
      contactPhone: '+919800000001',
      contactEmail: 'owner@privacy.local',
      address: { city: 'Mumbai', state: 'MH' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerId },
      status: TenantStatus.ACTIVE,
      kyc: { status: KycStatus.VERIFIED },
      features: { scoring: true },
    });

    await harness.models.user.create([
      {
        _id: ownerId,
        firebaseUid: TOKEN_OWNER,
        name: 'Privacy Owner',
        phone: '+919800000001',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: playerId,
        firebaseUid: TOKEN_PLAYER,
        name: 'Rohan Sharma',
        phone: '+919811122233',
        email: 'rohan.sharma@private.local',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
    ]);

    await harness.models.venue.create({
      _id: venueId,
      tenantId,
      name: 'Privacy Arena',
      slug: 'privacy-arena',
      address: { line1: '2 Link Rd', city: 'Mumbai', state: 'MH', pincode: '400053' },
      location: { type: 'Point', coordinates: [72.83, 19.13] },
      contact: '+919800000001',
      sports: ['BADMINTON'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Court P1',
      sport: 'BADMINTON',
      sizeLabel: 'Badminton Court',
      surface: 'Synthetic',
      status: GroundStatus.ACTIVE,
    });

    const startTime = new Date(Date.now() + 10 * 60_000);
    await harness.models.booking.create({
      _id: bookingId,
      tenantId,
      venueId,
      groundId,
      userId: playerId,
      slotIds: [new Types.ObjectId()],
      bookingCode: 'THPRIV01',
      startTime,
      endTime: new Date(startTime.getTime() + 60 * 60_000),
      status: BookingStatus.CONFIRMED,
      idempotencyKey: 'idem-priv-1',
      pricing: {
        subtotalPaise: 40000,
        discountPaise: 0,
        totalPaise: 40000,
        platformFeePaise: 1000,
        gatewayFeePaise: 0,
        ownerAmountPaise: 39000,
        commissionBpsApplied: 250,
      },
      customer: {
        name: 'Rohan Sharma',
        phone: '+919811122233',
        email: 'rohan.sharma@private.local',
      },
    });
  });

  it('1. Public & shared DTOs contain zero PII or internal IDs and mask minor names cleanly', async () => {
    const server = harness.app.getHttpServer();

    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        bookingId: bookingId.toString(),
        sport: 'BADMINTON',
        visibility: MatchVisibility.LINK,
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 't1', name: 'Aces', shortName: 'ACE' },
          { teamId: 't2', name: 'Nets', shortName: 'NET' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'Arjun Kulkarni', teamId: 't1', isMinor: true },
          { participantId: 'p2', displayName: 'Vikram Patel', teamId: 't2', isMinor: false },
        ],
      })
      .expect(201);

    const shareToken = createRes.body.shareToken;
    const pubRes = await request(server).get(`/matches/${shareToken}`).expect(200);
    const sbRes = await request(server).get(`/matches/${shareToken}/scoreboard`).expect(200);

    // Recursive forbidden key scan on public DTOs
    expect(scanObjectForForbiddenKeys(pubRes.body)).toEqual([]);
    expect(scanObjectForForbiddenKeys(sbRes.body)).toEqual([]);

    // No raw booking phone/email anywhere
    const rawStr = JSON.stringify(pubRes.body) + JSON.stringify(sbRes.body);
    expect(rawStr).not.toContain('9811122233');
    expect(rawStr).not.toContain('rohan.sharma@private.local');
    expect(rawStr).not.toContain(bookingId.toString());
    expect(rawStr).not.toContain(tenantId.toString());

    // Minor name masked to First + Initial
    const p1 = pubRes.body.participants.find((p: any) => p.participantId === 'p1');
    expect(p1.displayName).toBe('Arjun K.');
    expect(p1.isMinor).toBe(true);

    // Minor match excluded from /live and /venues/:id/matches even if PUBLIC & started
    const matchId = createRes.body.match._id;
    await request(server)
      .patch(`/owner/matches/${matchId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({ visibility: MatchVisibility.PUBLIC })
      .expect(200);
    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({})
      .expect(200);

    const liveRes = await request(server).get('/live?city=Mumbai').expect(200);
    expect(liveRes.body.data.map((m: any) => m.id)).not.toContain(matchId);
    const venueRes = await request(server).get(`/venues/${venueId.toString()}/matches`).expect(200);
    expect(venueRes.body.data.map((m: any) => m.id)).not.toContain(matchId);
  });

  it('2. Archives old matches to gzipped JSONL and transparently rehydrates on read & correction', async () => {
    const server = harness.app.getHttpServer();

    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        sport: 'BADMINTON',
        visibility: MatchVisibility.PUBLIC,
        scheduledAt: new Date(Date.now() - 400 * 86400_000).toISOString(),
        teams: [
          { teamId: 't1', name: 'Old Aces', shortName: 'OLA' },
          { teamId: 't2', name: 'Old Nets', shortName: 'OLN' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'Karan', teamId: 't1' },
          { participantId: 'p2', displayName: 'Rohan', teamId: 't2' },
        ],
      })
      .expect(201);

    const matchId = createRes.body.match._id;
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .expect(200);
    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({})
      .expect(200);
    const pt = await request(server)
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({ eventId: crypto.randomUUID(), type: 'POINT', payload: { winnerTeamId: 't1' } })
      .expect(200);
    await request(server)
      .post(`/owner/matches/${matchId}/end`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({})
      .expect(200);

    // Backdate endedAt by 14 months directly in test DB
    const fourteenMonthsAgo = new Date();
    fourteenMonthsAgo.setMonth(fourteenMonthsAgo.getMonth() - 14);
    await harness.models.match.updateOne(
      { _id: new Types.ObjectId(matchId), tenantId },
      { $set: { endedAt: fourteenMonthsAgo } },
    );

    const archiveService = harness.app.get(ScoringArchiveService);
    const eventRepo = harness.app.get(MatchEventRepository);

    const archRes = await archiveService.archiveEligibleMatches(new Date(), 50, true);
    expect(archRes.processed).toBe(1);
    expect(archRes.s3Keys[0]).toContain(
      `scoring-archive/${tenantId.toString()}/${matchId}/events.jsonl.gz`,
    );

    // Hot events were pruned while Match summary & state stayed hot
    expect(await eventRepo.findByMatchPublic(matchId)).toHaveLength(0);
    const archivedMatch = await harness.app.get(MatchRepository).findByIdPublicSafe(matchId);
    expect(archivedMatch?.archivedEventsS3Key).toBeDefined();
    expect(archivedMatch?.state).toBeDefined();

    // Querying public endpoint transparently rehydrates events cleanly!
    const rehydratedGet = await request(server).get(`/matches/${matchId}`).expect(200);
    expect(rehydratedGet.body.lastSeq).toBe(pt.body.seq + 1);
    expect(await eventRepo.findByMatchPublic(matchId)).toHaveLength(4);
  });

  it('3. DPDP user anonymisation & data portability export preserve match integrity', async () => {
    const server = harness.app.getHttpServer();

    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        sport: 'BADMINTON',
        visibility: MatchVisibility.PUBLIC,
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 't1', name: 'Strikers', shortName: 'STR' },
          { teamId: 't2', name: 'Challengers', shortName: 'CHL' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'Rohan Sharma', teamId: 't1' },
          { participantId: 'p2', displayName: 'Other Player', teamId: 't2' },
        ],
      })
      .expect(201);

    const matchId = createRes.body.match._id;
    const codeRes = await request(server)
      .post(`/owner/matches/${matchId}/participants/p1/claim-codes`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .expect(200);

    await request(server)
      .post(`/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .send({ code: codeRes.body.code })
      .expect(200);

    // Export data via UsersService includes participated matches
    const usersService = new UsersService(
      harness.app.get(UserRepository),
      harness.app.get(UserCacheService),
      { revokeRefreshTokens: vi.fn() } as any,
      { record: vi.fn() } as any,
      harness.models.tenant as any,
      harness.models.booking as any,
      undefined,
      harness.app.get(MatchRepository),
    );
    const exported = await usersService.exportData(playerId.toString());
    expect(exported.matches).toHaveLength(1);
    expect(exported.matches[0]!.id).toBe(matchId);

    // Execute DPDP irreversible anonymisation
    const anonService = harness.app.get(UserAnonymizationService);
    const anonRes = await anonService.anonymizeUserAcrossPlatform(playerId.toString());
    expect(anonRes.matchesAnonymised).toBe(1);

    const scrubbedUser = await harness.models.user.findById(playerId).lean();
    expect(scrubbedUser?.name).toBe('Deleted User');
    expect(scrubbedUser?.phone).toBeUndefined();
    expect(scrubbedUser?.email).toBeUndefined();

    // Public match remains visible & valid, opponent untouched, claimed player pseudonymized
    const matchAfter = await request(server).get(`/matches/${matchId}`).expect(200);
    const p1After = matchAfter.body.participants.find((p: any) => p.participantId === 'p1');
    const p2After = matchAfter.body.participants.find((p: any) => p.participantId === 'p2');
    expect(p1After.displayName).toMatch(/^Player-[A-F0-9]{4}$/);
    expect(p2After.displayName).toBe('Other Player');
  });

  it('4. Notification templates render en & hi and ScoringNotificationListener dispatches push-only events', async () => {
    // 1. Validate templates in en + hi
    const enAdded = renderTemplate('match_participant_added', NotificationChannel.PUSH, 'en', {
      matchId: 'm1',
      sport: 'CRICKET',
      venueName: 'TurfOne',
    });
    const hiAdded = renderTemplate('match_participant_added', NotificationChannel.PUSH, 'hi', {
      matchId: 'm1',
      sport: 'CRICKET',
      venueName: 'TurfOne',
    });
    expect(enAdded.push?.title).toContain('Roster');
    expect(hiAdded.push?.title).toContain('रोस्टर');

    const hiCompleted = renderTemplate('match_completed_result', NotificationChannel.PUSH, 'hi', {
      matchId: 'm1',
      sport: 'FOOTBALL',
      venueName: 'Arena',
      summary: 'A won 3-1',
    });
    expect(hiCompleted.push?.title).toContain('मैच समाप्त');

    const enRevised = renderTemplate('match_result_corrected', NotificationChannel.PUSH, 'en', {
      matchId: 'm1',
      revision: 2,
      reason: 'Scorer correction',
    });
    expect(enRevised.push?.body).toContain('revision #2');

    // Routing matrix defaults strictly exclude SMS & WhatsApp for scoring
    expect(DEFAULT_CHANNEL_MATRIX['scoring.match.completed']?.defaultChannels).toEqual([
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
    ]);

    // 2. Listener dispatches cleanly
    const mockDispatch = vi.fn().mockResolvedValue(undefined);
    const listener = new ScoringNotificationListener({ dispatch: mockDispatch } as any);

    await listener.handleParticipantClaimed(
      new ParticipantClaimedDomainEvent('m1', 't1', 'p1', 'u1'),
    );
    await listener.handleMatchCompleted(
      new MatchCompletedDomainEvent('m1', 't1', 'BADMINTON', { summary: { key: 'win' } }, 'Arena', [
        'u1',
        'u2',
      ]),
    );
    await listener.handleResultRevised(
      new MatchResultRevisedDomainEvent('m1', 't1', 2, {}, 'Fix', ['u1']),
    );

    expect(mockDispatch).toHaveBeenCalledTimes(4);
    expect(mockDispatch.mock.calls.map(c => c[0].eventKey)).toEqual([
      'scoring.participant.added',
      'scoring.match.completed',
      'scoring.match.completed',
      'scoring.match.resultRevised',
    ]);
  });
});
