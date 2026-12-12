import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Review, ReviewDocument } from '../schemas/review.schema';
import { VenueRepository } from '../repositories/venue.repository';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import { User, UserDocument } from '../../users/schemas/user.schema';
import { CreateReviewDto, UpdateReviewDto } from '../dto/create-review.dto';
import { BookingStatus } from '@turfhub/shared';

@Injectable()
export class ReviewService {
  constructor(
    @InjectModel(Review.name) private readonly reviewModel: Model<ReviewDocument>,
    private readonly venueRepo: VenueRepository,
    @InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  /**
   * Public list of reviews with rating breakdown and masked reviewer names
   */
  async getVenueReviews(venueId: string, page = 1, limit = 10) {
    if (!Types.ObjectId.isValid(venueId)) {
      throw new BadRequestException({ code: 'INVALID_VENUE_ID', message: 'Invalid venue ID' });
    }
    const venueOid = new Types.ObjectId(venueId);
    const safePage = Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1);
    const safeLimit = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 10));
    const skip = (safePage - 1) * safeLimit;
    const publicFilter = { venueId: venueOid, status: { $ne: 'HIDDEN' } };

    const [reviews, total, distribution] = await Promise.all([
      this.reviewModel
        .find(publicFilter, null, { bypassTenantGuard: true })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(safeLimit)
        .lean()
        .exec(),
      this.reviewModel.countDocuments(publicFilter, { bypassTenantGuard: true } as any),
      this.reviewModel.aggregate([
        { $match: publicFilter },
        { $group: { _id: '$rating', count: { $sum: 1 } } },
      ]),
    ]);

    // Fetch user names for masking
    const userIds = reviews.map(r => r.userId);
    const users = await this.userModel
      .find({ _id: { $in: userIds } }, 'name', { bypassTenantGuard: true })
      .lean();
    const userMap = new Map(users.map(u => [u._id.toString(), u.name]));

    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalScore = 0;
    for (const d of distribution) {
      ratingDistribution[d._id] = d.count;
      totalScore += d._id * d.count;
    }
    const averageRating = total > 0 ? Number((totalScore / total).toFixed(1)) : 0;

    const formattedReviews = reviews.map(r => {
      const rawName = userMap.get(r.userId.toString()) || 'Player';
      const nameParts = rawName.trim().split(/\s+/);
      const lastName = nameParts[nameParts.length - 1];
      const maskedName =
        nameParts.length > 1 && lastName ? `${nameParts[0]} ${lastName[0]}.` : rawName;

      return {
        id: r._id.toString(),
        authorName: maskedName,
        rating: r.rating,
        comment: r.comment,
        photos: r.photos || [],
        reply: r.reply,
        createdAt: r.createdAt,
      };
    });

    return {
      data: formattedReviews,
      meta: {
        total,
        page: safePage,
        limit: safeLimit,
        averageRating,
        ratingDistribution,
      },
    };
  }

  /**
   * Player submits review for a completed/checked-in/ended booking
   */
  async createReview(userId: string, bookingId: string, dto: CreateReviewDto) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException({ code: 'INVALID_BOOKING_ID', message: 'Invalid booking ID' });
    }
    const bookingOid = new Types.ObjectId(bookingId);
    const userOid = new Types.ObjectId(userId);

    const booking = await this.bookingModel.findById(bookingOid, null, {
      bypassTenantGuard: true,
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    }

    if (booking.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot review another user booking',
      });
    }

    const bookingEnded = booking.endTime ? new Date(booking.endTime).getTime() <= Date.now() : false;
    const isEligible =
      booking.status === BookingStatus.COMPLETED ||
      Boolean(booking.checkedInAt) ||
      (booking.status === BookingStatus.CONFIRMED && bookingEnded);

    if (!isEligible) {
      throw new BadRequestException({
        code: 'BOOKING_NOT_ELIGIBLE_FOR_REVIEW',
        message: 'Reviews can only be submitted after checking in or completing a match.',
      });
    }

    const existingReview = await this.reviewModel.findOne({ bookingId: bookingOid }, null, {
      bypassTenantGuard: true,
    });
    if (existingReview) {
      throw new BadRequestException({
        code: 'REVIEW_ALREADY_EXISTS',
        message: 'A review has already been submitted for this booking',
      });
    }

    const review = new this.reviewModel({
      tenantId: booking.tenantId,
      venueId: booking.venueId,
      bookingId: bookingOid,
      userId: userOid,
      rating: dto.rating,
      comment: dto.comment?.trim(),
      photos: dto.photos || [],
      status: 'PUBLISHED',
    });

    await review.save();

    // Recompute venue average rating & review count (published reviews only)
    const stats = await this.reviewModel.aggregate([
      { $match: { venueId: booking.venueId, status: { $ne: 'HIDDEN' } } },
      { $group: { _id: null, avgRating: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);

    if (stats.length > 0) {
      await this.venueRepo.updateRating(
        booking.venueId,
        Number(stats[0].avgRating.toFixed(1)),
        stats[0].count,
      );
    }

    return {
      id: review._id.toString(),
      rating: review.rating,
      comment: review.comment,
      photos: review.photos,
      createdAt: review.createdAt,
    };
  }

  /**
   * Player updates review within 24 hours
   */
  async updateReview(userId: string, bookingId: string, dto: UpdateReviewDto) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException({ code: 'INVALID_BOOKING_ID', message: 'Invalid booking ID' });
    }
    const bookingOid = new Types.ObjectId(bookingId);
    const review = await this.reviewModel.findOne({ bookingId: bookingOid }, null, {
      bypassTenantGuard: true,
    });

    if (!review) {
      throw new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
    }

    if (review.userId.toString() !== userId) {
      throw new ForbiddenException({
        code: 'ACCESS_DENIED',
        message: 'Cannot modify another user review',
      });
    }

    const twentyFourHours = 24 * 60 * 60 * 1000;
    if (Date.now() - new Date(review.createdAt).getTime() > twentyFourHours) {
      throw new BadRequestException({
        code: 'REVIEW_EDIT_WINDOW_EXPIRED',
        message: 'Reviews can only be edited within 24 hours of posting',
      });
    }

    if (dto.rating !== undefined) review.rating = dto.rating;
    if (dto.comment !== undefined) review.comment = dto.comment.trim();
    if (dto.photos !== undefined) review.photos = dto.photos;

    await review.save();

    if (dto.rating !== undefined) {
      const stats = await this.reviewModel.aggregate([
        { $match: { venueId: review.venueId, status: { $ne: 'HIDDEN' } } },
        { $group: { _id: null, avgRating: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]);
      if (stats.length > 0) {
        await this.venueRepo.updateRating(
          review.venueId,
          Number(stats[0].avgRating.toFixed(1)),
          stats[0].count,
        );
      }
    }

    return {
      id: review._id.toString(),
      rating: review.rating,
      comment: review.comment,
      photos: review.photos,
      updatedAt: review.updatedAt,
    };
  }

  /**
   * Player retrieves all reviews they posted
   */
  async getPlayerReviews(userId: string) {
    const userOid = new Types.ObjectId(userId);
    const reviews = await this.reviewModel
      .find({ userId: userOid }, null, { bypassTenantGuard: true })
      .sort({ createdAt: -1 })
      .lean()
      .exec();

    const venueIds = reviews.map(r => r.venueId);
    const venues = await this.venueRepo.findPublicVenuesByIds(venueIds);
    const venueMap = new Map(venues.map(v => [v._id.toString(), v]));

    return reviews.map(r => ({
      id: r._id.toString(),
      bookingId: r.bookingId.toString(),
      venueId: r.venueId.toString(),
      venueName: venueMap.get(r.venueId.toString())?.name || 'Venue',
      venueSlug: venueMap.get(r.venueId.toString())?.slug || '',
      rating: r.rating,
      comment: r.comment,
      photos: r.photos || [],
      reply: r.reply,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }
}
