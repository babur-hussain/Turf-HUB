import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Match, MatchSchema } from './schemas/match.schema';
import { MatchEvent, MatchEventSchema } from './schemas/match-event.schema';
import { MatchEventVoid, MatchEventVoidSchema } from './schemas/match-event-void.schema';
import { MatchSnapshot, MatchSnapshotSchema } from './schemas/match-snapshot.schema';
import { TvDisplay, TvDisplaySchema } from './schemas/tv-display.schema';
import { PairingSession, PairingSessionSchema } from './schemas/pairing-session.schema';
import { MatchFollow, MatchFollowSchema } from './schemas/match-follow.schema';
import { MatchRepository } from './repositories/match.repository';
import { MatchEventRepository } from './repositories/match-event.repository';
import { TvDisplayRepository } from './repositories/tv-display.repository';
import { EventStoreService } from './services/event-store.service';
import { ScorerLeaseService } from './services/scorer-lease.service';
import { ScoringStreamService } from './services/scoring-stream.service';
import { ScoringArchiveService } from './services/scoring-archive.service';
import { UserAnonymizationService } from './services/user-anonymization.service';
import { ScoringService } from './services/scoring.service';
import { TvDisplayService } from './services/tv-display.service';
import { DeviceAuthGuard } from './guards/device-auth.guard';
import { OwnerMatchController } from './controllers/owner-match.controller';
import { OwnerScoringContextController } from './controllers/owner-scoring-context.controller';
import { PublicMatchController } from './controllers/public-match.controller';
import { AdminMatchController } from './controllers/admin-match.controller';
import { TvDisplayController } from './controllers/tv-display.controller';
import { PlayerMatchFollowController } from './controllers/player-match-follow.controller';
import { RedisService } from '../../database/redis.service';
import { VenuesModule } from '../venues/venues.module';
import { BookingsModule } from '../bookings/bookings.module';
import { TenantsModule } from '../tenants/tenants.module';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Match.name, schema: MatchSchema },
      { name: MatchEvent.name, schema: MatchEventSchema },
      { name: MatchEventVoid.name, schema: MatchEventVoidSchema },
      { name: MatchSnapshot.name, schema: MatchSnapshotSchema },
      { name: TvDisplay.name, schema: TvDisplaySchema },
      { name: PairingSession.name, schema: PairingSessionSchema },
      { name: MatchFollow.name, schema: MatchFollowSchema },
    ]),
    VenuesModule,
    forwardRef(() => BookingsModule),
    TenantsModule,
    forwardRef(() => AdminModule),
  ],
  controllers: [
    OwnerMatchController,
    OwnerScoringContextController,
    PublicMatchController,
    AdminMatchController,
    TvDisplayController,
    PlayerMatchFollowController,
  ],
  providers: [
    RedisService,
    MatchRepository,
    MatchEventRepository,
    TvDisplayRepository,
    ScoringArchiveService,
    EventStoreService,
    ScorerLeaseService,
    ScoringStreamService,
    UserAnonymizationService,
    ScoringService,
    TvDisplayService,
    DeviceAuthGuard,
  ],
  exports: [
    MongooseModule,
    MatchRepository,
    MatchEventRepository,
    TvDisplayRepository,
    ScoringArchiveService,
    EventStoreService,
    ScorerLeaseService,
    ScoringStreamService,
    UserAnonymizationService,
    ScoringService,
    TvDisplayService,
  ],
})
export class ScoringModule {}
