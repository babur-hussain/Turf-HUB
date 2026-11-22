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

  /**
   * Finds a booking by its public human-readable code within the current tenant workspace.
   */
  async findByBookingCode(bookingCode: string): Promise<BookingDocument | null> {
    return this.findOne({ bookingCode: bookingCode.toUpperCase().trim() });
  }

  /**
   * Finds stale pending bookings whose hold has expired (used by background job across tenants).
   */
  async findPendingStaleHolds(now = new Date()): Promise<BookingDocument[]> {
    return (await this.model
      .find(
        {
          status: BookingStatus.PENDING_PAYMENT,
          holdExpiresAt: { $lte: now },
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .exec()) as unknown as BookingDocument[];
  }

  /**
   * Finds confirmed bookings that have ended and should be auto-completed (across tenants).
   */
  async findConfirmedEndingBefore(cutoff: Date): Promise<BookingDocument[]> {
    return (await this.model
      .find(
        {
          status: BookingStatus.CONFIRMED,
          endTime: { $lte: cutoff },
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .exec()) as unknown as BookingDocument[];
  }

  /**
   * Finds confirmed bookings eligible for reminders.
   */
  async findConfirmedForReminders(
    windowStart: Date,
    windowEnd: Date,
    reminderType: 'sent120m' | 'sent30m',
  ): Promise<BookingDocument[]> {
    const reminderQueryKey = `reminders.${reminderType}`;
    return (await this.model
      .find(
        {
          status: BookingStatus.CONFIRMED,
          startTime: { $gte: windowStart, $lte: windowEnd },
          [reminderQueryKey]: false,
        },
        null,
        { bypassTenantGuard: true } as any,
      )
      .exec()) as unknown as BookingDocument[];
  }

  /**
   * Aggregates booking summary stats for an owner/tenant.
   */
  async getSummaryStats(tenantId: string | Types.ObjectId, venueId?: string) {
    const tenantOid = new Types.ObjectId(tenantId);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    const match: any = { tenantId: tenantOid };
    if (venueId) {
      match.venueId = new Types.ObjectId(venueId);
    }

    const [todayStats, upcomingStats, pastStats, revenueStats] = await Promise.all([
      // Bookings today
      this.model.aggregate([
        {
          $match: {
            ...match,
            startTime: { $gte: startOfToday, $lt: endOfToday },
            status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED] },
          },
        },
        { $count: 'count' },
      ]),
      // Upcoming bookings
      this.model.aggregate([
        {
          $match: {
            ...match,
            startTime: { $gte: now },
            status: BookingStatus.CONFIRMED,
          },
        },
        { $count: 'count' },
      ]),
      // Past bookings
      this.model.aggregate([
        {
          $match: {
            ...match,
            endTime: { $lt: now },
            status: BookingStatus.COMPLETED,
          },
        },
        { $count: 'count' },
      ]),
      // Total revenue (paise)
      this.model.aggregate([
        {
          $match: {
            ...match,
            status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED] },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenuePaise: { $sum: '$pricing.ownerAmountPaise' },
            totalPlatformFeePaise: { $sum: '$pricing.platformFeePaise' },
            totalBookings: { $sum: 1 },
          },
        },
      ]),
    ]);

    return {
      todayBookingsCount: todayStats[0]?.count || 0,
      upcomingBookingsCount: upcomingStats[0]?.count || 0,
      pastBookingsCount: pastStats[0]?.count || 0,
      totalRevenuePaise: revenueStats[0]?.totalRevenuePaise || 0,
      totalPlatformFeePaise: revenueStats[0]?.totalPlatformFeePaise || 0,
      totalBookings: revenueStats[0]?.totalBookings || 0,
    };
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
