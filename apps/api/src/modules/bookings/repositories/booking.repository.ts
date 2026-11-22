import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Booking, BookingDocument } from '../schemas/booking.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { BookingStatus } from '@turfhub/shared';

@Injectable()
export class BookingRepository extends TenantScopedRepository<BookingDocument> {
  constructor(@InjectModel(Booking.name) bookingModel: Model<BookingDocument>) {
    super(bookingModel);
  }

  async findUpcomingConfirmedBookingsForVenue(
    venueId: string | Types.ObjectId,
  ): Promise<BookingDocument[]> {
    return this.find({
      venueId: new Types.ObjectId(venueId),
      status: BookingStatus.CONFIRMED,
      startTime: { $gte: new Date() },
    });
  }

  async findUpcomingBookingsForGround(
    groundId: string | Types.ObjectId,
  ): Promise<BookingDocument[]> {
    return this.find({
      groundId: new Types.ObjectId(groundId),
      status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] },
      startTime: { $gte: new Date() },
    });
  }

  async findUpcomingBookingsForVenueDates(
    venueId: string | Types.ObjectId,
    dateRanges: Array<{ start: Date; end: Date }>,
  ): Promise<BookingDocument[]> {
    if (!dateRanges.length) return [];
    return this.find({
      venueId: new Types.ObjectId(venueId),
      status: { $in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] },
      $or: dateRanges.map(r => ({
        startTime: { $lt: r.end },
        endTime: { $gt: r.start },
      })),
    });
  }
}
