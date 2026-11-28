import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@turfhub/shared';
import { Review, ReviewDocument } from '../../venues/schemas/review.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { AuditLogService } from '../services/audit-log.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(
    @InjectModel(Review.name) private readonly reviewModel: Model<ReviewDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>,
    private readonly auditLogService: AuditLogService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List customer reviews for admin moderation' })
  @ApiResponse({ status: 200, description: 'Paginated customer reviews' })
  async listReviews(
    @Query('status') _status?: string,
    @Query('search') _search?: string,
    @Query('limit') limit = 50,
  ) {
    const reviews = await this.reviewModel
      .find({}, null, { bypassTenantGuard: true } as any)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(limit) || 50, 100))
      .lean()
      .exec();

    // Populate associated venues, users, and bookings
    const venueIds = reviews.map(r => r.venueId);
    const userIds = reviews.map(r => r.userId);
    const bookingIds = reviews.map(r => r.bookingId);

    const [venues, users, bookings] = await Promise.all([
      this.venueModel
        .find({ _id: { $in: venueIds } }, null, { bypassTenantGuard: true } as any)
        .select('name')
        .lean()
        .exec(),
      this.userModel
        .find({ _id: { $in: userIds } })
        .select('name phone')
        .lean()
        .exec(),
      this.bookingModel
        .find({ _id: { $in: bookingIds } }, null, { bypassTenantGuard: true } as any)
        .select('bookingCode')
        .lean()
        .exec(),
    ]);

    const venueMap = new Map(venues.map(v => [v._id.toString(), v.name]));
    const userMap = new Map(users.map(u => [u._id.toString(), u]));
    const bookingMap = new Map(bookings.map(b => [b._id.toString(), b.bookingCode]));

    return reviews.map((r: any) => {
      const u = userMap.get(r.userId?.toString());
      return {
        id: r._id.toString(),
        venueId: r.venueId?.toString(),
        venueName: venueMap.get(r.venueId?.toString()) || 'Unknown Venue',
        bookingCode: bookingMap.get(r.bookingId?.toString()) || 'TH-UNKNOWN',
        userName: u?.name || 'Customer',
        userPhone: u?.phone || '+91 98*** *****',
        rating: r.rating,
        comment: r.comment || '',
        status: (r as any).status || 'PUBLISHED',
        flagReason: (r as any).flagReason,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      };
    });
  }

  @Post(':id/hide')
  @ApiOperation({ summary: 'Hide review from public view' })
  async hideReview(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @CurrentUser('userId') adminId: string,
  ) {
    const review = await this.reviewModel.findById(id);
    if (review) {
      (review as any).status = 'HIDDEN';
      (review as any).flagReason = body.reason;
      await review.save();

      await this.auditLogService.record({
        actorId: adminId,
        action: 'HIDE_REVIEW',
        entity: 'Review',
        entityId: id,
        after: { reason: body.reason },
      });
    }
    return { success: true };
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish or restore review' })
  async publishReview(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser('userId') adminId: string,
  ) {
    const review = await this.reviewModel.findById(id);
    if (review) {
      (review as any).status = 'PUBLISHED';
      (review as any).flagReason = undefined;
      await review.save();

      await this.auditLogService.record({
        actorId: adminId,
        action: 'PUBLISH_REVIEW',
        entity: 'Review',
        entityId: id,
        after: { reason: body?.reason || 'Restored' },
      });
    }
    return { success: true };
  }
}
