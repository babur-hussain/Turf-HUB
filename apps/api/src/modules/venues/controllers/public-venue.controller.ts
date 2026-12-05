import { Controller, Get, Param, Query, Header, Res, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import crypto from 'crypto';
import { Public } from '../../../common/decorators/public.decorator';
import { PublicVenueService } from '../services/public-venue.service';
import { PublicVenueQueryDto } from '../dto/public-venue.dto';

@ApiTags('Public Venues')
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller('venues')
export class PublicVenueController {
  constructor(private readonly publicVenueService: PublicVenueService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Search and filter live venues (geo search, amenities, price, rating)' })
  @ApiResponse({ status: 200, description: 'Lean list of public venues' })
  @Header('Cache-Control', 'public, max-age=60')
  async searchVenues(@Query() query: PublicVenueQueryDto, @Res() res: Response) {
    const result = await this.publicVenueService.searchVenues(query);
    const etag = crypto.createHash('md5').update(JSON.stringify(result)).digest('hex');
    res.setHeader('ETag', `"${etag}"`);
    return res.status(HttpStatus.OK).json(result);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Get('sitemap')
  @ApiOperation({ summary: 'Get live venue slugs and updated timestamps for SEO sitemap' })
  @ApiResponse({ status: 200, description: 'Sitemap entries' })
  @Header('Cache-Control', 'public, max-age=3600')
  async getSitemap() {
    return this.publicVenueService.getSitemap();
  }

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get full public details of a venue by slug' })
  @ApiResponse({ status: 200, description: 'Public venue detail' })
  @Header('Cache-Control', 'public, max-age=60')
  async getVenueBySlug(@Param('slug') slug: string, @Res() res: Response) {
    const result = await this.publicVenueService.getVenueBySlug(slug);
    const etag = crypto.createHash('md5').update(JSON.stringify(result)).digest('hex');
    res.setHeader('ETag', `"${etag}"`);
    return res.status(HttpStatus.OK).json(result);
  }
}
