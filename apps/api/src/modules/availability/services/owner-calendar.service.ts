import { Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, Model } from 'mongoose';
import { differenceInCalendarDays, parseISO, addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE, SlotStatus } from '@turfhub/shared';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { SlotRepository } from '../repositories/slot.repository';
import { Booking, BookingDocument } from '../../bookings/schemas/booking.schema';
import {
  OwnerVenueDayCalendarResponseDto,
  OwnerGroundRangeCalendarResponseDto,
  OwnerVenueOccupancyResponseDto,
  OwnerSlotDetailDto,
  OwnerDailyGroundSlotsDto,
  GroundOccupancySummaryDto,
  HeatmapCellDto,
} from '../dto/owner-calendar.dto';

@Injectable()
export class OwnerCalendarService {
  constructor(
    private readonly venueRepo: VenueRepository,
    private readonly groundRepo: GroundRepository,
    private readonly slotRepo: SlotRepository,
    @Optional()
    @InjectModel(Booking.name)
    private readonly bookingModel?: Model<BookingDocument>,
  ) {}

  /**
   * Retrieves full slot details across all grounds of a venue for a single day.
   * Scoped strictly to the authenticated tenant.
   */
  async getVenueDayCalendar(
    venueId: string,
    dateStr: string,
  ): Promise<OwnerVenueDayCalendarResponseDto> {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Venue not found in current tenant workspace',
      });
    }

    const timezone = venue.timezone || DEFAULT_TIMEZONE;
    const grounds = await this.groundRepo.findByVenue(venue.id);
    const groundIds = grounds.map(g => g._id as Types.ObjectId);

    // Calculate day bounds in venue's timezone
    const fromUtc = fromZonedTime(`${dateStr} 00:00:00`, timezone);
    const toUtc = fromZonedTime(`${dateStr} 23:59:59.999`, timezone);
    const bufferToUtc = new Date(toUtc.getTime() + 4 * 3600000); // 4h buffer for late night/overnight

    const slots = await this.slotRepo.find({
      venueId: venue._id,
      groundId: { $in: groundIds },
      startTime: { $gte: fromUtc, $lt: bufferToUtc },
    } as any);

    const bookingMap = await this.getBookingMap(slots, venue.tenantId);

    const groundsCalendar = grounds.map(ground => {
      const gSlots = slots
        .filter(s => s.groundId.equals(ground._id))
        .map(s => this.mapToOwnerSlotDetail(s, bookingMap));

      return {
        groundId: ground.id,
        groundName: ground.name,
        slots: gSlots,
      };
    });

    return {
      venueId: venue.id,
      date: dateStr,
      timezone,
      grounds: groundsCalendar,
    };
  }

  /**
   * Retrieves calendar and occupancy metrics for a single ground over a range (max 31 days).
   */
  async getGroundRangeCalendar(
    groundId: string,
    fromDateStr: string,
    toDateStr: string,
  ): Promise<OwnerGroundRangeCalendarResponseDto> {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground || ground.deletedAt) {
      throw new NotFoundException({
        code: 'GROUND_NOT_FOUND',
        message: 'Ground not found in current tenant workspace',
      });
    }

    const venue = await this.venueRepo.findById(ground.venueId);
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Parent venue not found in current tenant workspace',
      });
    }

    const fromDate = parseISO(fromDateStr);
    const toDate = parseISO(toDateStr);
    const diff = differenceInCalendarDays(toDate, fromDate);

    if (diff < 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'to date must be greater than or equal to from date',
      });
    }
    if (diff > 31) {
      throw new BadRequestException({
        code: 'RANGE_EXCEEDS_LIMIT',
        message: 'Calendar range query cannot exceed 31 days',
      });
    }

    const timezone = venue.timezone || DEFAULT_TIMEZONE;
    const fromUtc = fromZonedTime(`${fromDateStr} 00:00:00`, timezone);
    const toUtc = fromZonedTime(`${toDateStr} 23:59:59.999`, timezone);

    const slots = await this.slotRepo.find({
      groundId: ground._id,
      startTime: { $gte: fromUtc, $lt: toUtc },
    } as any);

    const bookingMap = await this.getBookingMap(slots, venue.tenantId);

    // Group by Date in venue's timezone
    const daysMap = new Map<string, OwnerSlotDetailDto[]>();
    let iterDate = new Date(fromDate);
    while (iterDate <= toDate) {
      const dStr = format(iterDate, 'yyyy-MM-dd');
      daysMap.set(dStr, []);
      iterDate = addDays(iterDate, 1);
    }

    for (const slot of slots) {
      const slotZoned = toZonedTime(slot.startTime, timezone);
      const dStr = format(slotZoned, 'yyyy-MM-dd', { timeZone: timezone });
      if (daysMap.has(dStr)) {
        daysMap.get(dStr)!.push(this.mapToOwnerSlotDetail(slot, bookingMap));
      }
    }

    const days: OwnerDailyGroundSlotsDto[] = [];
    for (const [date, dailySlots] of daysMap.entries()) {
      const totalSlots = dailySlots.length;
      const bookedSlots = dailySlots.filter(s => s.state === SlotStatus.BOOKED).length;
      const occupancyPercentage =
        totalSlots > 0 ? Number(((bookedSlots / totalSlots) * 100).toFixed(1)) : 0;

      days.push({
        date,
        totalSlots,
        bookedSlots,
        occupancyPercentage,
        slots: dailySlots,
      });
    }

    return {
      groundId: ground.id,
      groundName: ground.name,
      timezone,
      days,
    };
  }

  /**
   * Venue occupancy metrics and hourly heatmap over a range (max 31 days).
   */
  async getVenueOccupancy(
    venueId: string,
    fromDateStr: string,
    toDateStr: string,
  ): Promise<OwnerVenueOccupancyResponseDto> {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Venue not found in current tenant workspace',
      });
    }

    const fromDate = parseISO(fromDateStr);
    const toDate = parseISO(toDateStr);
    const diff = differenceInCalendarDays(toDate, fromDate);

    if (diff < 0 || diff > 31) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'Range must be between 0 and 31 days',
      });
    }

    const timezone = venue.timezone || DEFAULT_TIMEZONE;
    const grounds = await this.groundRepo.findByVenue(venue.id);
    const groundIds = grounds.map(g => g._id as Types.ObjectId);

    const fromUtc = fromZonedTime(`${fromDateStr} 00:00:00`, timezone);
    const toUtc = fromZonedTime(`${toDateStr} 23:59:59.999`, timezone);

    const slots = await this.slotRepo.find({
      venueId: venue._id,
      groundId: { $in: groundIds },
      startTime: { $gte: fromUtc, $lt: toUtc },
    } as any);

    const totalOperatingSlots = slots.length;
    const totalBookedSlots = slots.filter(s => s.status === SlotStatus.BOOKED).length;
    const totalBlockedSlots = slots.filter(s => s.status === SlotStatus.BLOCKED).length;
    const totalAvailableSlots = slots.filter(s => s.status === SlotStatus.AVAILABLE).length;

    const overallOccupancyPercentage =
      totalOperatingSlots > 0
        ? Number(((totalBookedSlots / totalOperatingSlots) * 100).toFixed(1))
        : 0;

    // Per-ground breakdown
    const groundsSummary: GroundOccupancySummaryDto[] = grounds.map(ground => {
      const gSlots = slots.filter(s => s.groundId.equals(ground._id));
      const gTotal = gSlots.length;
      const gBooked = gSlots.filter(s => s.status === SlotStatus.BOOKED).length;
      const gOccupancy = gTotal > 0 ? Number(((gBooked / gTotal) * 100).toFixed(1)) : 0;

      return {
        groundId: ground.id,
        groundName: ground.name,
        totalSlots: gTotal,
        bookedSlots: gBooked,
        occupancyPercentage: gOccupancy,
      };
    });

    // Heatmap grid (7 days x 24 hours = 168 cells)
    const heatmapMap = new Map<string, { total: number; booked: number }>();
    for (let day = 0; day < 7; day++) {
      for (let hour = 0; hour < 24; hour++) {
        heatmapMap.set(`${day}#${hour}`, { total: 0, booked: 0 });
      }
    }

    for (const slot of slots) {
      const zoned = toZonedTime(slot.startTime, timezone);
      const day = zoned.getDay();
      const hour = zoned.getHours();
      const cell = heatmapMap.get(`${day}#${hour}`);
      if (cell) {
        cell.total += 1;
        if (slot.status === SlotStatus.BOOKED) {
          cell.booked += 1;
        }
      }
    }

    const heatmap: HeatmapCellDto[] = [];
    for (const [key, cell] of heatmapMap.entries()) {
      const [dayStr, hourStr] = key.split('#');
      const dayOfWeek = parseInt(dayStr!, 10);
      const hour = parseInt(hourStr!, 10);
      const ratio = cell.total > 0 ? Number((cell.booked / cell.total).toFixed(2)) : 0;

      heatmap.push({ dayOfWeek, hour, ratio });
    }

    return {
      venueId: venue.id,
      timezone,
      overallOccupancyPercentage,
      totalOperatingSlots,
      totalBookedSlots,
      totalBlockedSlots,
      totalAvailableSlots,
      grounds: groundsSummary,
      heatmap,
    };
  }

  private async getBookingMap(slots: any[], tenantId?: Types.ObjectId | string): Promise<Map<string, any>> {
    if (!this.bookingModel) return new Map();
    const bookingIds = slots.filter(s => s.bookingId).map(s => s.bookingId);
    if (!bookingIds.length) return new Map();

    const filter: Record<string, any> = { _id: { $in: bookingIds } };
    if (tenantId) {
      filter.tenantId = tenantId;
    }

    const bookings = await this.bookingModel
      .find(
        filter,
        { _id: 1, bookingCode: 1, customer: 1, 'pricing.totalPaise': 1, status: 1, source: 1 },
        tenantId ? undefined : ({ bypassTenantGuard: true } as any),
      )
      .lean()
      .exec();

    return new Map(bookings.map(b => [(b as any)._id.toString(), b]));
  }

  private mapToOwnerSlotDetail(slot: any, bookingMap?: Map<string, any>): OwnerSlotDetailDto {
    let bookingSummary = null;
    if (slot.bookingId && bookingMap) {
      const b = bookingMap.get(slot.bookingId.toString());
      if (b) {
        bookingSummary = {
          bookingId: b._id.toString(),
          bookingCode: b.bookingCode,
          customerName: b.customer?.name || '',
          customerPhone: b.customer?.phone || '',
          totalPaise: b.pricing?.totalPaise || 0,
          status: b.status,
          source: b.source,
        };
      }
    }

    return {
      slotId: slot._id.toString(),
      groundId: slot.groundId.toString(),
      startTime: slot.startTime,
      endTime: slot.endTime,
      state: slot.status,
      blockId: slot.blockId ? slot.blockId.toString() : null,
      blockReason: slot.blockReason || null,
      bookingId: slot.bookingId ? slot.bookingId.toString() : null,
      heldUntil: slot.heldUntil || null,
      bookingSummary,
    };
  }
}
