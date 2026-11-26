import { Controller, Post, Patch, Get, Param, Body, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ReviewService } from '../services/review.service';
import { CreateReviewDto, UpdateReviewDto } from '../dto/create-review.dto';

@ApiTags('Player Reviews')
@ApiBearerAuth()
@Controller()
export class PlayerReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post('v1/bookings/:id/reviews')
  @ApiOperation({ summary: 'Submit review for completed booking' })
  @ApiResponse({ status: 201, description: 'Review submitted' })
  async createReview(
    @Req() req: any,
    @Param('id') bookingId: string,
    @Body() dto: CreateReviewDto,
  ) {
    const userId = req.user.userId;
    return this.reviewService.createReview(userId, bookingId, dto);
  }

  @Patch('v1/bookings/:id/reviews')
  @ApiOperation({ summary: 'Update review within 24 hours of posting' })
  @ApiResponse({ status: 200, description: 'Review updated' })
  async updateReview(
    @Req() req: any,
    @Param('id') bookingId: string,
    @Body() dto: UpdateReviewDto,
  ) {
    const userId = req.user.userId;
    return this.reviewService.updateReview(userId, bookingId, dto);
  }

  @Get('v1/users/me/reviews')
  @ApiOperation({ summary: 'Get reviews submitted by authenticated player' })
  @ApiResponse({ status: 200, description: 'Player reviews list' })
  async getMyReviews(@Req() req: any) {
    const userId = req.user.userId;
    return this.reviewService.getPlayerReviews(userId);
  }
}
