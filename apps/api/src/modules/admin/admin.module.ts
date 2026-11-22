import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditLog, AuditLogSchema } from './schemas/audit-log.schema';
import { AuditLogService } from './services/audit-log.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './services/admin-users.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }]),
    forwardRef(() => UsersModule),
  ],
  controllers: [AdminUsersController],
  providers: [AuditLogService, AdminUsersService],
  exports: [AuditLogService, AdminUsersService],
})
export class AdminModule {}
