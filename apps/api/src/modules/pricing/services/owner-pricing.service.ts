import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { format, toZonedTime } from 'date-fns-tz';
import { DayType, DEFAULT_TIMEZONE, VenueStatus } from '@turfhub/shared';
import { PricingRuleRepository } from '../repositories/pricing-rule.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { PricingCoverageService } from './pricing-coverage.service';
import { PricingHelper } from '../helpers/pricing.helper';
import { AuditLogService } from '../../admin/services/audit-log.service';

export interface CreatePricingRuleDto {
  name: string;
  dayType: DayType;
  dates?: Date[];
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  pricePaise: number;
  priority?: number;
  validFrom?: Date;
  validTo?: Date;
  active?: boolean;
}

export interface UpdatePricingRuleDto {
  name?: string;
  dayType?: DayType;
  dates?: Date[];
  startTime?: string;
  endTime?: string;
  pricePaise?: number;
  priority?: number;
  validFrom?: Date;
  validTo?: Date;
  active?: boolean;
}

@Injectable()
export class OwnerPricingService {
  private readonly minPricePaise: number;
  private readonly maxPricePaise: number;

  constructor(
    private readonly pricingRuleRepo: PricingRuleRepository,
    private readonly groundRepo: GroundRepository,
    private readonly venueRepo: VenueRepository,
    private readonly coverageService: PricingCoverageService,
    private readonly pricingHelper: PricingHelper,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
  ) {
    this.minPricePaise = Number(this.configService.get('MIN_SLOT_PRICE_PAISE')) || 10000;
    this.maxPricePaise = Number(this.configService.get('MAX_SLOT_PRICE_PAISE')) || 5000000;
  }

  async getPricingRules(groundId: string) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }
    return this.pricingRuleRepo.find({ groundId: new Types.ObjectId(groundId) });
  }

  async validatePricingRule(groundId: string, dto: CreatePricingRuleDto) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    if (dto.pricePaise < this.minPricePaise || dto.pricePaise > this.maxPricePaise) {
      return {
        valid: false,
        error: `Price must be between ${this.minPricePaise} and ${this.maxPricePaise} paise`,
      };
    }

    const overlap = await this.pricingRuleRepo.findOverlappingRule(groundId, {
      dayType: dto.dayType,
      dates: dto.dates,
      startTime: dto.startTime,
      endTime: dto.endTime,
      priority: dto.priority ?? 0,
    });

    if (overlap) {
      return {
        valid: false,
        error: `Pricing rule overlaps with existing rule '${overlap.name}' of the same priority`,
        conflictingRule: overlap,
      };
    }

    return { valid: true };
  }

  async createPricingRule(
    groundId: string,
    dto: CreatePricingRuleDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    if (dto.pricePaise < this.minPricePaise || dto.pricePaise > this.maxPricePaise) {
      throw new BadRequestException({
        code: 'PRICE_OUT_OF_BOUNDS',
        message: `Price must be between ${this.minPricePaise} and ${this.maxPricePaise} paise`,
      });
    }

    const overlap = await this.pricingRuleRepo.findOverlappingRule(groundId, {
      dayType: dto.dayType,
      dates: dto.dates,
      startTime: dto.startTime,
      endTime: dto.endTime,
      priority: dto.priority ?? 0,
    });

    if (overlap) {
      throw new BadRequestException({
        code: 'PRICING_RULE_OVERLAP',
        message: `Pricing rule overlaps with existing rule '${overlap.name}' with same priority and day type`,
      });
    }

    const rule = await this.pricingRuleRepo.create({
      groundId: new Types.ObjectId(groundId),
      name: dto.name,
      dayType: dto.dayType,
      dates: dto.dates || [],
      startTime: dto.startTime,
      endTime: dto.endTime,
      pricePaise: dto.pricePaise,
      priority: dto.priority ?? 0,
      validFrom: dto.validFrom,
      validTo: dto.validTo,
      active: dto.active ?? true,
    } as any);

    await this.recomputeVenuePricing(ground.venueId.toString());

    await this.auditLog.record({
      actorId: userId,
      tenantId: rule.tenantId.toString(),
      action: 'PRICING_RULE_CREATED',
      entity: 'PricingRule',
      entityId: rule.id,
      after: { name: rule.name, groundId, pricePaise: rule.pricePaise },
      ip,
      userAgent,
    });

    return rule;
  }

  async updatePricingRule(
    ruleId: string,
    dto: UpdatePricingRuleDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const rule = await this.pricingRuleRepo.findById(ruleId);
    if (!rule) {
      throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Pricing rule not found' });
    }

    const ground = await this.groundRepo.findById(rule.groundId.toString());
    const venue = ground ? await this.venueRepo.findById(ground.venueId.toString()) : null;

    if (dto.pricePaise !== undefined) {
      if (dto.pricePaise < this.minPricePaise || dto.pricePaise > this.maxPricePaise) {
        throw new BadRequestException({
          code: 'PRICE_OUT_OF_BOUNDS',
          message: `Price must be between ${this.minPricePaise} and ${this.maxPricePaise} paise`,
        });
      }
    }

    const merged = {
      dayType: dto.dayType ?? rule.dayType,
      dates: dto.dates ?? rule.dates,
      startTime: dto.startTime ?? rule.startTime,
      endTime: dto.endTime ?? rule.endTime,
      priority: dto.priority ?? rule.priority,
    };

    const overlap = await this.pricingRuleRepo.findOverlappingRule(
      rule.groundId.toString(),
      merged,
      ruleId,
    );

    if (overlap) {
      throw new BadRequestException({
        code: 'PRICING_RULE_OVERLAP',
        message: `Updated pricing rule would overlap with existing rule '${overlap.name}'`,
      });
    }

    const updated = await this.pricingRuleRepo.findByIdAndUpdate(ruleId, { $set: dto });

    // If venue is LIVE, ensure update did not create any pricing gaps
    if (venue && venue.status === VenueStatus.LIVE) {
      const coverage = await this.coverageService.check(rule.groundId.toString());
      if (!coverage.covered) {
        // Rollback change
        await this.pricingRuleRepo.findByIdAndUpdate(ruleId, {
          $set: {
            name: rule.name,
            dayType: rule.dayType,
            dates: rule.dates,
            startTime: rule.startTime,
            endTime: rule.endTime,
            pricePaise: rule.pricePaise,
            priority: rule.priority,
            active: rule.active,
          },
        });
        throw new BadRequestException({
          code: 'PRICING_COVERAGE_GAP',
          message: 'Pricing rule change creates a coverage gap on a LIVE venue. Action rejected.',
          uncoveredWindows: coverage.uncoveredWindows,
        });
      }
    }

    if (ground) {
      await this.recomputeVenuePricing(ground.venueId.toString());
    }

    await this.auditLog.record({
      actorId: userId,
      tenantId: rule.tenantId.toString(),
      action: 'PRICING_RULE_UPDATED',
      entity: 'PricingRule',
      entityId: rule.id,
      before: { name: rule.name, pricePaise: rule.pricePaise },
      after: dto,
      ip,
      userAgent,
    });

    return updated;
  }

  async deletePricingRule(ruleId: string, userId: string, ip?: string, userAgent?: string) {
    const rule = await this.pricingRuleRepo.findById(ruleId);
    if (!rule) {
      throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Pricing rule not found' });
    }

    const ground = await this.groundRepo.findById(rule.groundId.toString());
    const venue = ground ? await this.venueRepo.findById(ground.venueId.toString()) : null;

    // Check if venue is LIVE: test if deleting would create gap
    await this.pricingRuleRepo.deleteById(ruleId);

    if (venue && venue.status === VenueStatus.LIVE) {
      const coverage = await this.coverageService.check(rule.groundId.toString());
      if (!coverage.covered) {
        // Restore rule
        await this.pricingRuleRepo.create({
          _id: rule._id,
          tenantId: rule.tenantId,
          groundId: rule.groundId,
          name: rule.name,
          dayType: rule.dayType,
          dates: rule.dates,
          startTime: rule.startTime,
          endTime: rule.endTime,
          pricePaise: rule.pricePaise,
          priority: rule.priority,
          validFrom: rule.validFrom,
          validTo: rule.validTo,
          active: rule.active,
        } as any);

        throw new BadRequestException({
          code: 'PRICING_COVERAGE_GAP',
          message: 'Deleting this pricing rule creates an uncovered window on a LIVE venue.',
          uncoveredWindows: coverage.uncoveredWindows,
        });
      }
    }

    if (ground) {
      await this.recomputeVenuePricing(ground.venueId.toString());
    }

    await this.auditLog.record({
      actorId: userId,
      tenantId: rule.tenantId.toString(),
      action: 'PRICING_RULE_DELETED',
      entity: 'PricingRule',
      entityId: rule.id,
      before: { name: rule.name, pricePaise: rule.pricePaise },
      ip,
      userAgent,
    });

    return { success: true, message: 'Pricing rule deleted' };
  }

  async pricingPreview(groundId: string, fromDateStr: string, toDateStr: string) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    const venue = await this.venueRepo.findById(ground.venueId.toString());
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;

    const from = new Date(fromDateStr);
    const to = new Date(toDateStr);

    const previewGrid: Array<{
      date: string;
      slots: Array<{ startTime: string; endTime: string; pricePaise: number }>;
    }> = [];

    const current = new Date(from);
    while (current <= to) {
      const zonedDay = toZonedTime(current, timezone);
      const dateStr = format(zonedDay, 'yyyy-MM-dd', { timeZone: timezone });
      const dayOfWeek = zonedDay.getDay();

      const windows = ground.operatingHours.filter(h => h.dayOfWeek === dayOfWeek);
      const daySlots: Array<{ startTime: string; endTime: string; pricePaise: number }> = [];

      for (const w of windows) {
        const [openH, openM] = w.open.split(':').map(Number);
        const [closeH, closeM] = w.close.split(':').map(Number);
        const openMin = (openH || 0) * 60 + (openM || 0);
        let closeMin = (closeH || 0) * 60 + (closeM || 0);
        if (closeMin <= openMin) closeMin += 24 * 60;

        let cur = openMin;
        const dur = ground.slotDurationMinutes || 60;
        while (cur + dur <= closeMin) {
          const sH = Math.floor((cur % 1440) / 60);
          const sM = cur % 60;
          const eH = Math.floor(((cur + dur) % 1440) / 60);
          const eM = (cur + dur) % 60;

          const sTime = `${String(sH).padStart(2, '0')}:${String(sM).padStart(2, '0')}`;
          const eTime = `${String(eH).padStart(2, '0')}:${String(eM).padStart(2, '0')}`;

          const slotDateStr =
            cur >= 1440 ? format(new Date(current.getTime() + 86400000), 'yyyy-MM-dd') : dateStr;
          const dateObj = new Date(`${slotDateStr}T${sTime}:00`);

          let pricePaise = 0;
          try {
            pricePaise = await this.pricingHelper.resolvePrice(groundId, dateObj);
          } catch {
            pricePaise = 0;
          }

          daySlots.push({ startTime: sTime, endTime: eTime, pricePaise });
          cur += dur;
        }
      }

      previewGrid.push({ date: dateStr, slots: daySlots });
      current.setDate(current.getDate() + 1);
    }

    return { groundId, from: fromDateStr, to: toDateStr, grid: previewGrid };
  }

  async recomputeVenuePricing(venueId: string) {
    const grounds = await this.groundRepo.findByVenue(venueId);
    if (!grounds.length) return;

    const groundIds = grounds.map(g => g._id);
    const rules = await this.pricingRuleRepo.find({
      groundId: { $in: groundIds },
      active: true,
    });

    const prices = rules.map(r => r.pricePaise).filter(p => p > 0);
    const minPricePaise = prices.length ? Math.min(...prices) : 0;
    const maxPricePaise = prices.length ? Math.max(...prices) : 0;
    const sports = Array.from(new Set(grounds.map(g => g.sport)));

    await this.venueRepo.updatePricingSummary(venueId, {
      minPricePaise,
      priceRange: { minPaise: minPricePaise, maxPaise: maxPricePaise },
      sports,
    });
  }
}
