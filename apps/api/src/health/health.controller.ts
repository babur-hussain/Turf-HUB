import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HealthResponse, HealthService } from './health.service';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check API and dependent services health (MongoDB, Redis)' })
  @ApiResponse({ status: 200, description: 'All core services healthy' })
  @ApiResponse({ status: 503, description: 'One or more services unhealthy' })
  async getHealth(): Promise<HealthResponse> {
    const { isHealthy, report } = await this.healthService.checkHealth();
    if (!isHealthy) {
      throw new HttpException(report, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }
}
