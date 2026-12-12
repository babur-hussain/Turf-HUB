import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Model, Types } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { escapeRegex } from '../../../common/utils/regex.util';
import { UserRole } from '@turfhub/shared';
import { Review, ReviewDocument } from '../../venues/schemas/review.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { AuditLogService } from '../services/audit-log.service';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';

export class HideReviewDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class PublishReviewDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

function maskPhone(phone?: string): string {
  if (!phone) return '+91 ******';
  if (phone.length <= 4) return '****';
  return `${phone.slice(0, 3)}***${phone.slice(-3)}`;
}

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
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('limit') limit = 50,
  ) {
    const filter: Record<string, any> = {};
    if (status === 'HIDDEN') {
      filter.status = 'HIDDEN';
    } else if (status === 'PUBLISHED') {
      filter.status = { $ne: 'HIDDEN' };
    }
    if (search && search.trim()) {
      const safe = escapeRegex(search.trim().slice(0, 100));
      filter.comment = { $regex: safe, $options: 'i' };
    }

    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const reviews = await this.reviewModel
      .find(filter, null, { bypassTenantGuard: true } as any)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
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
        userPhone: maskPhone(u?.phone),
        rating: r.rating,
        comment: r.comment || '',
        status: r.status || 'PUBLISHED',
        flagReason: r.flagReason,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      };
    });
  }

  private async recalculateVenueRating(venueId: Types.ObjectId) {
    const stats = await this.reviewModel.aggregate([
      { $match: { venueId, status: { $ne: 'HIDDEN' } } },
      { $group: { _id: null, avgRating: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    const avg = stats.length > 0 ? Number(stats[0].avgRating.toFixed(1)) : 0;
    const count = stats.length > 0 ? stats[0].count : 0;
    await this.venueModel.updateOne(
      { _id: venueId },
      { $set: { rating: avg, reviewCount: count } },
      { bypassTenantGuard: true } as any,
    );
  }

  @Post(':id/hide')
  @ApiOperation({ summary: 'Hide review from public view' })
  async hideReview(
    @Param('id') id: string,
    @Body() body: HideReviewDto,
    @CurrentUser('userId') adminId: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException({ code: 'INVALID_REVIEW_ID', message: 'Invalid review ID' });
    }
    const review = await this.reviewModel.findById(id, null, { bypassTenantGuard: true } as any);
    if (!review) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    review.status = 'HIDDEN';
    review.flagReason = body.reason.trim();
    if (Types.ObjectId.isValid(adminId)) {
      review.moderatedBy = new Types.ObjectId(adminId);
    }
    review.moderatedAt = new Date();
    await review.save();
    await this.recalculateVenueRating(review.venueId);

    await this.auditLogService.record({
      actorId: adminId,
      action: 'HIDE_REVIEW',
      entity: 'Review',
      entityId: id,
      after: { reason: body.reason },
    });
    return { success: true };
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Publish or restore review' })
  async publishReview(
    @Param('id') id: string,
    @Body() body: PublishReviewDto,
    @CurrentUser('userId') adminId: string,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException({ code: 'INVALID_REVIEW_ID', message: 'Invalid review ID' });
    }
    const review = await this.reviewModel.findById(id, null, { bypassTenantGuard: true } as any);
    if (!review) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    review.status = 'PUBLISHED';
    review.flagReason = undefined;
    if (Types.ObjectId.isValid(adminId)) {
      review.moderatedBy = new Types.ObjectId(adminId);
    }
    review.moderatedAt = new Date();
    await review.save();
    await this.recalculateVenueRating(review.venueId);

    await this.auditLogService.record({
      actorId: adminId,
      action: 'PUBLISH_REVIEW',
      entity: 'Review',
      entityId: id,
      after: { reason: body?.reason || 'Restored' },
    });
    return { success: true };
  }
}
