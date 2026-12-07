import { Module, Global, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UserRepository } from './repositories/user.repository';
import { UserCacheService } from './services/user-cache.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { AdminModule } from '../admin/admin.module';
import { ScoringModule } from '../scoring/scoring.module';
import { Tenant, TenantSchema } from '../tenants/schemas/tenant.schema';
import { Booking, BookingSchema } from '../bookings/schemas/booking.schema';
import { Venue, VenueSchema } from '../venues/schemas/venue.schema';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Tenant.name, schema: TenantSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Venue.name, schema: VenueSchema },
    ]),
    forwardRef(() => AdminModule),
    forwardRef(() => ScoringModule),
  ],
  controllers: [UsersController],
  providers: [UserRepository, UserCacheService, UsersService],
  exports: [UserRepository, UserCacheService, UsersService, MongooseModule],
})
export class UsersModule {}
