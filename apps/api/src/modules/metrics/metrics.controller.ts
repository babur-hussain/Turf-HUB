import { Controller, Get, Req, Res, Headers, ForbiddenException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { MetricsService } from './metrics.service';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('Observability')
@Public()
@Throttle({ default: { limit: 30, ttl: 60000 } })
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly metricsService: MetricsService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Prometheus metrics endpoint (internal scrape target)' })
  @ApiResponse({ status: 200, description: 'Prometheus formatted metrics' })
  async getMetrics(
    @Req() req: Request,
    @Res() res: Response,
    @Headers('authorization') authHeader?: string,
  ): Promise<void> {
    const isProd =
      this.config?.get('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production';

    if (isProd) {
      const expectedToken = this.config?.get<string>('METRICS_SCRAPE_TOKEN');
      const clientIp = req.ip || req.socket?.remoteAddress || '';
      const isInternalIp =
        clientIp === '127.0.0.1' ||
        clientIp === '::1' ||
        clientIp === '::ffff:127.0.0.1' ||
        clientIp.startsWith('10.') ||
        clientIp.startsWith('::ffff:10.') ||
        clientIp.startsWith('192.168.') ||
        /^::ffff:172\.(1[6-9]|2\d|3[01])\./.test(clientIp) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(clientIp);

      const hasValidToken = Boolean(expectedToken && authHeader === `Bearer ${expectedToken}`);
      if (!isInternalIp && !hasValidToken) {
        throw new ForbiddenException('Metrics endpoint restricted to internal scrapers');
      }
    }

    res.setHeader('Content-Type', this.metricsService.getContentType());
    const metrics = await this.metricsService.getMetrics();
    res.send(metrics);
  }
}
