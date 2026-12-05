import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@turfhub/shared';
import { DeepHealthResponse, HealthResponse, HealthService } from './health.service';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Standard health check (delegates to readiness)' })
  @ApiResponse({ status: 200, description: 'All core services healthy' })
  @ApiResponse({ status: 503, description: 'One or more services unhealthy' })
  async getHealth(): Promise<HealthResponse> {
    return this.getReady();
  }

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (returns 200 if process is running)' })
  @ApiResponse({ status: 200, description: 'Process is alive' })
  getLive(): { status: 'ok'; uptimeSeconds: number; timestamp: string } {
    return this.healthService.getLiveness();
  }

  @Public()
  @Get('ready')
  @ApiOperation({
    summary: 'Readiness probe for ALB target groups (verifies MongoDB, Redis, and shutdown state)',
  })
  @ApiResponse({ status: 200, description: 'Target is ready to accept traffic' })
  @ApiResponse({ status: 503, description: 'Target is not ready' })
  async getReady(): Promise<HealthResponse> {
    const { isHealthy, report } = await this.healthService.checkReadiness();
    if (!isHealthy) {
      throw new HttpException(report, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }

  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Get('deep')
  @ApiOperation({
    summary: 'Deep diagnostics probe (internal / admin: queues, migrations, circuits)',
  })
  @ApiResponse({ status: 200, description: 'Deep diagnostics completed' })
  @ApiResponse({ status: 503, description: 'Deep diagnostics reported issues' })
  async getDeep(): Promise<DeepHealthResponse> {
    const { isHealthy, report } = await this.healthService.checkDeepDiagnostics();
    if (!isHealthy) {
      throw new HttpException(report, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }
}
