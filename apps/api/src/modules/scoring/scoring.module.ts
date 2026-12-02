import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Match, MatchSchema } from './schemas/match.schema';
import { MatchEvent, MatchEventSchema } from './schemas/match-event.schema';
import { MatchEventVoid, MatchEventVoidSchema } from './schemas/match-event-void.schema';
import { MatchSnapshot, MatchSnapshotSchema } from './schemas/match-snapshot.schema';
import { MatchRepository } from './repositories/match.repository';
import { MatchEventRepository } from './repositories/match-event.repository';
import { EventStoreService } from './services/event-store.service';
import { ScorerLeaseService } from './services/scorer-lease.service';
import { ScoringStreamService } from './services/scoring-stream.service';
import { ScoringArchiveService } from './services/scoring-archive.service';
import { UserAnonymizationService } from './services/user-anonymization.service';
import { ScoringService } from './services/scoring.service';
import { OwnerMatchController } from './controllers/owner-match.controller';
import { PublicMatchController } from './controllers/public-match.controller';
import { AdminMatchController } from './controllers/admin-match.controller';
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
    ]),
    VenuesModule,
    BookingsModule,
    TenantsModule,
    forwardRef(() => AdminModule),
  ],
  controllers: [OwnerMatchController, PublicMatchController, AdminMatchController],
  providers: [
    RedisService,
    MatchRepository,
    MatchEventRepository,
    ScoringArchiveService,
    EventStoreService,
    ScorerLeaseService,
    ScoringStreamService,
    UserAnonymizationService,
    ScoringService,
  ],
  exports: [
    MongooseModule,
    MatchRepository,
    MatchEventRepository,
    ScoringArchiveService,
    EventStoreService,
    ScorerLeaseService,
    ScoringStreamService,
    UserAnonymizationService,
    ScoringService,
  ],
})
export class ScoringModule {}
