import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../common/decorators/public.decorator';
import { ReviewService } from '../services/review.service';

@ApiTags('Public Reviews')
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller('v1/venues')
export class PublicReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Public()
  @Get(':venueId/reviews')
  @ApiOperation({ summary: 'Get public venue reviews with distribution breakdown' })
  @ApiResponse({ status: 200, description: 'Paginated reviews' })
  async getVenueReviews(
    @Param('venueId') venueId: string,
    @Query('page') page = '1',
    @Query('limit') limit = '10',
  ) {
    return this.reviewService.getVenueReviews(venueId, parseInt(page, 10), parseInt(limit, 10));
  }
}
