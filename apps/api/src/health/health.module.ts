import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { GracefulShutdownService } from '../common/lifecycle/graceful-shutdown.service';

@Module({
  controllers: [HealthController],
  providers: [HealthService, GracefulShutdownService],
  exports: [HealthService, GracefulShutdownService],
})
export class HealthModule {}
