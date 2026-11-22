import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { subDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SlotStatus, SportType, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { Slot, SlotDocument } from '../schemas/slot.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';

export interface PublicSlotDto {
  _id: Types.ObjectId;
  venueId: Types.ObjectId;
  groundId: Types.ObjectId;
  startTime: Date;
  endTime: Date;
  status: SlotStatus;
  heldUntil?: Date;
  heldByUserId?: Types.ObjectId;
}

export interface CandidateVenueResult {
  candidateVenueIds: Types.ObjectId[];
  availableFromPaiseMap: Map<string, number>;
  venueStartTimesMap: Map<string, string[]>;
}

@Injectable()
export class PublicSlotReader {
  constructor(
    @InjectModel(Slot.name) private readonly slotModel: Model<SlotDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
  ) {}

  /**
   * Safe projected read-only query for day slots across grounds of a venue.
   * Strictly omits tenantId, bookingId, blockId, and blockReason.
   */
  async findDaySlots(
    venueId: Types.ObjectId | string,
    groundIds: Types.ObjectId[],
    fromUtc: Date,
    toUtc: Date,
  ): Promise<PublicSlotDto[]> {
    const venueOid = new Types.ObjectId(venueId);
    return this.slotModel
      .find(
        {
          venueId: venueOid,
          groundId: { $in: groundIds },
          startTime: { $gte: fromUtc, $lt: toUtc },
        },
        {
          _id: 1,
          venueId: 1,
          groundId: 1,
          startTime: 1,
          endTime: 1,
          status: 1,
          heldUntil: 1,
          heldByUserId: 1,
        },
        { bypassTenantGuard: true },
      )
      .sort({ startTime: 1 })
      .lean()
      .exec() as Promise<PublicSlotDto[]>;
  }

  /**
   * Aggregates count of AVAILABLE slots per date and ground over a range (max 14 days).
   */
  async findRangeAvailability(
    venueId: Types.ObjectId | string,
    groundIds: Types.ObjectId[],
    fromUtc: Date,
    toUtc: Date,
    timezone = DEFAULT_TIMEZONE,
  ): Promise<Array<{ date: string; groundId: string; availableCount: number }>> {
    const venueOid = new Types.ObjectId(venueId);
    const now = new Date();

    const rawSlots = await this.slotModel
      .find(
        {
          venueId: venueOid,
          groundId: { $in: groundIds },
          startTime: { $gte: fromUtc, $lt: toUtc },
          $or: [
            { status: SlotStatus.AVAILABLE },
            { status: SlotStatus.HELD, heldUntil: { $lt: now } },
          ],
        },
        {
          groundId: 1,
          startTime: 1,
        },
        { bypassTenantGuard: true },
      )
      .lean()
      .exec();

    // Group in-memory by venue-local YYYY-MM-DD and groundId
    const countMap = new Map<string, number>();
    for (const slot of rawSlots) {
      if (slot.startTime < now) continue; // Skip past slots
      const dateStr = format(toZonedTime(slot.startTime, timezone), 'yyyy-MM-dd', {
        timeZone: timezone,
      });
      const key = `${dateStr}#${slot.groundId.toString()}`;
      countMap.set(key, (countMap.get(key) || 0) + 1);
    }

    const results: Array<{ date: string; groundId: string; availableCount: number }> = [];
    for (const [key, availableCount] of countMap.entries()) {
      const [date, groundId] = key.split('#');
      if (date && groundId) {
        results.push({ date, groundId, availableCount });
      }
    }

    return results;
  }

  /**
   * Discovers candidate venues for date/time search.
   * Exact mode: venues where a ground has all consecutive slots covering [startTime, startTime+duration) AVAILABLE.
   * Window mode: venues with ANY available slots within [windowFrom, windowTo), collecting available start times (limit 5).
   */
  async findCandidateVenuesForDateTime(params: {
    dateStr: string; // YYYY-MM-DD
    startTimeStr?: string; // HH:mm
    durationMinutes?: number;
    sport?: SportType;
    mode?: 'exact' | 'window';
    windowFromStr?: string; // HH:mm
    windowToStr?: string; // HH:mm
    maxCandidates?: number;
  }): Promise<CandidateVenueResult> {
    const mode = params.mode || 'exact';
    const duration = params.durationMinutes || 60;
    const maxCandidates = params.maxCandidates || 2000;
    const now = new Date();

    // 1. Find grounds matching sport (if provided)
    const groundFilter: any = { deletedAt: null };
    if (params.sport) {
      groundFilter.sport = params.sport;
    }
    const matchingGrounds = await this.groundModel
      .find(
        groundFilter,
        { _id: 1, venueId: 1, slotDurationMinutes: 1, bookingCutoffMinutes: 1 },
        {
          bypassTenantGuard: true,
        },
      )
      .lean()
      .exec();

    if (matchingGrounds.length === 0) {
      return {
        candidateVenueIds: [],
        availableFromPaiseMap: new Map(),
        venueStartTimesMap: new Map(),
      };
    }

    const groundMap = new Map(matchingGrounds.map(g => [g._id.toString(), g]));
    const groundIds = matchingGrounds.map(g => g._id);

    // Fetch venues for timezone conversion
    const venueIds = [...new Set(matchingGrounds.map(g => g.venueId.toString()))].map(
      id => new Types.ObjectId(id),
    );
    const venues = await this.venueModel
      .find(
        { _id: { $in: venueIds }, deletedAt: null },
        { _id: 1, timezone: 1, minPricePaise: 1 },
        { bypassTenantGuard: true },
      )
      .lean()
      .exec();

    const venueTimezoneMap = new Map<string, string>();
    const venuePriceMap = new Map<string, number>();
    for (const v of venues) {
      venueTimezoneMap.set(v._id.toString(), v.timezone || DEFAULT_TIMEZONE);
      if (v.minPricePaise) {
        venuePriceMap.set(v._id.toString(), v.minPricePaise);
      }
    }

    // Default UTC window for the day
    const dayStartUtc = new Date(`${params.dateStr}T00:00:00.000Z`);
    const dayEndUtc = new Date(`${params.dateStr}T23:59:59.999Z`);
    // Buffer for overnight hours (from day start to next day 04:00 UTC)
    const searchFromUtc = new Date(dayStartUtc.getTime() - 6 * 3600000);
    const searchToUtc = new Date(dayEndUtc.getTime() + 12 * 3600000);

    // Fetch all slots for these grounds within the broader day window
    const slots = await this.slotModel
      .find(
        {
          groundId: { $in: groundIds },
          startTime: { $gte: searchFromUtc, $lt: searchToUtc },
          $or: [
            { status: SlotStatus.AVAILABLE },
            { status: SlotStatus.HELD, heldUntil: { $lt: now } },
          ],
        },
        { _id: 1, venueId: 1, groundId: 1, startTime: 1, endTime: 1 },
        { bypassTenantGuard: true },
      )
      .sort({ startTime: 1 })
      .lean()
      .exec();

    // Group slots by groundId
    const slotsByGround = new Map<string, typeof slots>();
    for (const slot of slots) {
      const gId = slot.groundId.toString();
      if (!slotsByGround.has(gId)) {
        slotsByGround.set(gId, []);
      }
      slotsByGround.get(gId)!.push(slot);
    }

    const qualifyingVenueIds = new Set<string>();
    const venueStartTimesMap = new Map<string, string[]>();

    if (mode === 'exact') {
      const startTimeStr = params.startTimeStr || '06:00';
      const slotsNeededCount = Math.max(1, Math.round(duration / 60));

      for (const [gId, gSlots] of slotsByGround.entries()) {
        const ground = groundMap.get(gId);
        if (!ground) continue;
        const venueIdStr = ground.venueId.toString();
        const timezone = venueTimezoneMap.get(venueIdStr) || DEFAULT_TIMEZONE;
        const cutoffMinutes = ground.bookingCutoffMinutes ?? 30;
        const cutoffTime = new Date(now.getTime() + cutoffMinutes * 60000);

        // Convert query date + startTime to UTC in venue's timezone
        const targetStartUtc = fromZonedTime(`${params.dateStr} ${startTimeStr}:00`, timezone);
        const targetEndUtc = new Date(targetStartUtc.getTime() + duration * 60000);

        // Filter ground slots that fall in [targetStartUtc, targetEndUtc)
        const relevantSlots = gSlots
          .filter(
            s =>
              s.startTime >= targetStartUtc &&
              s.endTime <= targetEndUtc &&
              s.startTime >= cutoffTime,
          )
          .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

        // Check contiguity and total duration
        if (relevantSlots.length >= slotsNeededCount) {
          let isContiguous = true;
          for (let i = 0; i < relevantSlots.length - 1; i++) {
            const currentSlot = relevantSlots[i];
            const nextSlot = relevantSlots[i + 1];
            if (
              currentSlot &&
              nextSlot &&
              currentSlot.endTime.getTime() !== nextSlot.startTime.getTime()
            ) {
              isContiguous = false;
              break;
            }
          }

          const firstSlot = relevantSlots[0];
          const lastSlot = relevantSlots[relevantSlots.length - 1];
          if (
            isContiguous &&
            firstSlot &&
            lastSlot &&
            firstSlot.startTime.getTime() === targetStartUtc.getTime() &&
            lastSlot.endTime.getTime() === targetEndUtc.getTime()
          ) {
            qualifyingVenueIds.add(venueIdStr);
          }
        }
      }
    } else {
      // Window mode: from windowFromStr to windowToStr
      const winFrom = params.windowFromStr || '06:00';
      const winTo = params.windowToStr || '23:00';

      for (const [gId, gSlots] of slotsByGround.entries()) {
        const ground = groundMap.get(gId);
        if (!ground) continue;
        const venueIdStr = ground.venueId.toString();
        const timezone = venueTimezoneMap.get(venueIdStr) || DEFAULT_TIMEZONE;
        const cutoffMinutes = ground.bookingCutoffMinutes ?? 30;
        const cutoffTime = new Date(now.getTime() + cutoffMinutes * 60000);

        const winStartUtc = fromZonedTime(`${params.dateStr} ${winFrom}:00`, timezone);
        const winEndUtc = fromZonedTime(`${params.dateStr} ${winTo}:00`, timezone);

        for (const slot of gSlots) {
          if (
            slot.startTime >= winStartUtc &&
            slot.endTime <= winEndUtc &&
            slot.startTime >= cutoffTime
          ) {
            qualifyingVenueIds.add(venueIdStr);
            const slotLocalTime = format(toZonedTime(slot.startTime, timezone), 'HH:mm', {
              timeZone: timezone,
            });

            if (!venueStartTimesMap.has(venueIdStr)) {
              venueStartTimesMap.set(venueIdStr, []);
            }
            const times = venueStartTimesMap.get(venueIdStr)!;
            if (!times.includes(slotLocalTime) && times.length < 5) {
              times.push(slotLocalTime);
            }
          }
        }
      }
    }

    const candidateVenueIds = Array.from(qualifyingVenueIds)
      .slice(0, maxCandidates)
      .map(id => new Types.ObjectId(id));

    return {
      candidateVenueIds,
      availableFromPaiseMap: venuePriceMap,
      venueStartTimesMap,
    };
  }

  /**
   * Average booked-slot ratio by hour for the last 60 days from slots collection.
   * Returns null if insufficient data (< 10 total slots).
   */
  async getPopularTimes(
    venueId: Types.ObjectId | string,
  ): Promise<Array<{ hour: number; bookedRatio: number }> | null> {
    const venueOid = new Types.ObjectId(venueId);
    const cutoff = subDays(new Date(), 60);

    const venue = await this.venueModel
      .findById(venueOid, { timezone: 1 }, { bypassTenantGuard: true })
      .lean()
      .exec();
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;

    const pipeline = [
      {
        $match: {
          venueId: venueOid,
          startTime: { $gte: cutoff },
        },
      },
      {
        $project: {
          hour: {
            $hour: {
              date: '$startTime',
              timezone,
            },
          },
          isBooked: {
            $cond: [{ $eq: ['$status', SlotStatus.BOOKED] }, 1, 0],
          },
        },
      },
      {
        $group: {
          _id: '$hour',
          total: { $sum: 1 },
          booked: { $sum: '$isBooked' },
        },
      },
      { $sort: { _id: 1 as const } },
    ];

    const results = await this.slotModel.aggregate(pipeline).exec();

    const totalSample = results.reduce((acc, r) => acc + (r.total || 0), 0);
    if (totalSample < 10) {
      return null;
    }

    // Fill all 24 hours
    const hourMap = new Map(results.map(r => [r._id, r]));
    const popularHours: Array<{ hour: number; bookedRatio: number }> = [];

    for (let h = 0; h < 24; h++) {
      const data = hourMap.get(h);
      const ratio = data && data.total > 0 ? Number((data.booked / data.total).toFixed(2)) : 0;
      popularHours.push({ hour: h, bookedRatio: ratio });
    }

    return popularHours;
  }
}
