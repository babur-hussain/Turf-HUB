import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Tenant, TenantSchema } from './schemas/tenant.schema';
import { TenantRepository } from './repositories/tenant.repository';
import { TenantReadinessService } from './services/tenant-readiness.service';
import { OwnerTenantService } from './services/owner-tenant.service';
import { OwnerKycService } from './services/owner-kyc.service';
import { AdminTenantService } from './services/admin-tenant.service';
import { OwnerTenantController } from './controllers/owner-tenant.controller';
import { OwnerKycController } from './controllers/owner-kyc.controller';
import { AdminTenantController } from './controllers/admin-tenant.controller';
import { UsersModule } from '../users/users.module';
import { AdminModule } from '../admin/admin.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Tenant.name, schema: TenantSchema }]),
    forwardRef(() => UsersModule),
    forwardRef(() => AdminModule),
  ],
  controllers: [OwnerTenantController, OwnerKycController, AdminTenantController],
  providers: [
    TenantRepository,
    TenantReadinessService,
    OwnerTenantService,
    OwnerKycService,
    AdminTenantService,
  ],
  exports: [
    TenantRepository,
    TenantReadinessService,
    OwnerTenantService,
    OwnerKycService,
    AdminTenantService,
    MongooseModule,
  ],
})
export class TenantsModule {}
