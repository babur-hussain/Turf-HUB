import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection, Types } from 'mongoose';
import { addDays } from 'date-fns';
import {
  DEFAULT_TIMEZONE,
  PricingAdjustmentMode,
  PricingRuleKind,
  VenueStatus,
} from '@turfhub/shared';
import { PricingRuleRepository } from '../repositories/pricing-rule.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { SlotRepository } from '../../availability/repositories/slot.repository';
import { PricingCoverageService } from './pricing-coverage.service';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';
import { AuditLogService } from '../../admin/services/audit-log.service';
import {
  resolveAlignedBaseDuration,
  validateOperatingHours,
  validateSessionDurations,
} from '../../venues/services/owner-ground.service';
import { withTransaction } from '../../../database/database.module';
import { PricingResolutionContext } from '../helpers/pricing.helper';
import {
  buildManualOverrideRulePayloads,
  buildPricingSimulationGrid,
  validateRuleFieldsAgainstBounds,
} from '../helpers/pricing-rule-builder.helper';
import {
  AdminCreateManualOverrideDto,
  AdminCreateRulePayloadDto,
  AdminPricingPolicyPatchDto,
  UpdatePricingRuleDto,
} from '../dto/pricing.dto';
import { UpdateGroundDto } from '../../venues/dto/ground.dto';

@Injectable()
export class AdminPricingService {
  private readonly slotWindowDays: number;

  constructor(
    private readonly pricingRuleRepo: PricingRuleRepository,
    private readonly groundRepo: GroundRepository,
    private readonly venueRepo: VenueRepository,
    @Inject(forwardRef(() => SlotRepository))
    private readonly slotRepo: SlotRepository,
    private readonly coverageService: PricingCoverageService,
    private readonly adminSettingsService: AdminSettingsService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
    @InjectConnection() private readonly connection: Connection,
  ) {
    this.slotWindowDays = Number(this.configService.get('SLOT_GENERATION_DAYS')) || 30;
  }

  async getPolicy() {
    return this.adminSettingsService.getPricingPolicy();
  }

  async updatePolicy(
    dto: AdminPricingPolicyPatchDto,
    reason: string,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const updated = await this.adminSettingsService.updateSettings(
      {
        pricingPolicy: dto,
        reason: reason || 'Admin updated platform dynamic pricing policy',
      },
      adminId,
      { ip, userAgent },
    );
    return updated.pricingPolicy;
  }

  async listVenuesWithGrounds(query: { search?: string; status?: VenueStatus; city?: string }) {
    const { venues, total } = await this.venueRepo.adminFindVenues({
      status: query.status,
      city: query.city,
      limit: 100,
      skip: 0,
    });

    const filteredVenues = query.search
      ? venues.filter(v => {
          const term = query.search!.toLowerCase();
          return (
            v.name.toLowerCase().includes(term) ||
            v.address?.city?.toLowerCase().includes(term) ||
            v.slug?.toLowerCase().includes(term)
          );
        })
      : venues;

    const results = await Promise.all(
      filteredVenues.map(async v => {
        const grounds = await this.groundRepo.adminFindByVenue(v._id);
        const enrichedGrounds = await Promise.all(
          grounds.map(async g => {
            const rules = await this.pricingRuleRepo.findByGroundUnscoped(g._id);
            const activeRules = rules.filter(r => r.active);
            const baseCount = activeRules.filter(
              r => !r.ruleKind || r.ruleKind === PricingRuleKind.BASE,
            ).length;
            const dynamicCount = activeRules.filter(
              r => r.ruleKind === PricingRuleKind.DYNAMIC,
            ).length;
            const overrideCount = activeRules.filter(
              r => r.ruleKind === PricingRuleKind.MANUAL_OVERRIDE,
            ).length;

            return {
              id: g.id,
              name: g.name,
              sport: g.sport,
              sizeLabel: g.sizeLabel,
              status: g.status,
              slotDurationMinutes: g.slotDurationMinutes,
              allowedSessionDurations: g.allowedSessionDurations?.length
                ? g.allowedSessionDurations
                : [g.slotDurationMinutes],
              sessionPackageDiscounts: g.sessionPackageDiscounts || [],
              operatingHours: g.operatingHours || [],
              minBookingSlots: g.minBookingSlots,
              maxBookingSlots: g.maxBookingSlots,
              counts: {
                total: activeRules.length,
                base: baseCount,
                dynamic: dynamicCount,
                manualOverride: overrideCount,
              },
            };
          }),
        );

        return {
          id: v.id,
          name: v.name,
          slug: v.slug,
          city: v.address?.city,
          timezone: v.timezone || DEFAULT_TIMEZONE,
          status: v.status,
          minPricePaise: v.minPricePaise,
          priceRange: v.priceRange,
          grounds: enrichedGrounds,
        };
      }),
    );

    return {
      total,
      venues: results,
    };
  }

  async getGroundPricingWorkspace(groundId: string) {
    const ground = await this.groundRepo.findByIdUnscoped(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }
    const venue = await this.venueRepo.adminFindById(ground.venueId);
    const rules = await this.pricingRuleRepo.findByGroundUnscoped(groundId);
    const policy = await this.adminSettingsService.getPricingPolicy();

    return {
      venue: venue
        ? {
            id: venue.id,
            name: venue.name,
            city: venue.address?.city,
            timezone: venue.timezone || DEFAULT_TIMEZONE,
            weekendDays: (venue as any).weekendDays || [0, 6],
            status: venue.status,
          }
        : null,
      ground: {
        id: ground.id,
        name: ground.name,
        sport: ground.sport,
        sizeLabel: ground.sizeLabel,
        slotDurationMinutes: ground.slotDurationMinutes,
        allowedSessionDurations: ground.allowedSessionDurations?.length
          ? ground.allowedSessionDurations
          : [ground.slotDurationMinutes],
        sessionPackageDiscounts: ground.sessionPackageDiscounts || [],
        operatingHours: ground.operatingHours,
        minBookingSlots: ground.minBookingSlots,
        maxBookingSlots: ground.maxBookingSlots,
      },
      policy,
      rules,
    };
  }

  async createRulesForGrounds(
    dto: AdminCreateRulePayloadDto,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    if (!dto.groundIds || dto.groundIds.length === 0) {
      throw new BadRequestException({
        code: 'GROUNDS_REQUIRED',
        message: 'Select at least one ground to apply the pricing rule.',
      });
    }

    const grounds = await this.groundRepo.findByIdsUnscoped(dto.groundIds);
    if (grounds.length !== dto.groundIds.length) {
      throw new NotFoundException({
        code: 'GROUND_NOT_FOUND',
        message: 'One or more selected grounds were not found.',
      });
    }

    const policy = await this.adminSettingsService.getPricingPolicy();
    validateRuleFieldsAgainstBounds(
      {
        ...dto,
        adjustmentMode: dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE,
        dates: dto.dates?.map(d => new Date(d)),
        validFrom: dto.validFrom ? new Date(dto.validFrom) : undefined,
        validTo: dto.validTo ? new Date(dto.validTo) : undefined,
      },
      policy,
    );

    const parsedDates = dto.dates ? dto.dates.map(d => new Date(d)) : [];
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : undefined;
    const validTo = dto.validTo ? new Date(dto.validTo) : undefined;

    const createdRules = [];
    const touchedVenueMap = new Map<string, Types.ObjectId>();

    for (const ground of grounds) {
      const rule = await this.pricingRuleRepo.createWithTenant(ground.tenantId, {
        groundId: ground._id as Types.ObjectId,
        name: dto.name,
        ruleKind: dto.ruleKind ?? PricingRuleKind.DYNAMIC,
        adjustmentMode: dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE,
        dayType: dto.dayType,
        daysOfWeek: dto.daysOfWeek || [],
        dates: parsedDates,
        startTime: dto.startTime,
        endTime: dto.endTime,
        pricePaise: dto.pricePaise ?? 0,
        adjustmentBps: dto.adjustmentBps,
        adjustmentPaise: dto.adjustmentPaise,
        stackMode: dto.stackMode,
        priority: dto.priority ?? 10,
        occupancyThresholdPct: dto.occupancyThresholdPct,
        minLeadMinutes: dto.minLeadMinutes,
        maxLeadMinutes: dto.maxLeadMinutes,
        overrideMode: dto.overrideMode,
        overrideDays: dto.overrideDays,
        lockPrice: dto.lockPrice ?? true,
        mergeSlots: Boolean(dto.mergeSlots),
        reason: dto.reason,
        managedByRole: 'ADMIN',
        createdBy: Types.ObjectId.isValid(adminId) ? new Types.ObjectId(adminId) : undefined,
        validFrom,
        validTo,
        active: dto.active ?? true,
      });

      createdRules.push(rule);
      touchedVenueMap.set(ground.venueId.toString(), ground.tenantId);

      await this.auditLog.record({
        actorId: adminId,
        tenantId: ground.tenantId.toString(),
        action: 'ADMIN_PRICING_RULE_CREATED',
        entity: 'PricingRule',
        entityId: rule.id,
        after: {
          groundId: ground.id,
          name: rule.name,
          ruleKind: rule.ruleKind,
          adjustmentMode: rule.adjustmentMode,
          pricePaise: rule.pricePaise,
          adjustmentBps: rule.adjustmentBps,
          adjustmentPaise: rule.adjustmentPaise,
        },
        ip,
        userAgent,
      });
    }

    for (const [venueId, tenantId] of touchedVenueMap.entries()) {
      await this.recomputeVenuePricingWithTenant(venueId, tenantId);
    }

    return createdRules;
  }

  async createManualOverridesForGrounds(
    dto: AdminCreateManualOverrideDto,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    if (!dto.groundIds || dto.groundIds.length === 0) {
      throw new BadRequestException({
        code: 'GROUNDS_REQUIRED',
        message: 'Select at least one ground for manual override.',
      });
    }

    const grounds = await this.groundRepo.findByIdsUnscoped(dto.groundIds);
    if (grounds.length !== dto.groundIds.length) {
      throw new NotFoundException({
        code: 'GROUND_NOT_FOUND',
        message: 'One or more selected grounds were not found.',
      });
    }

    const policy = await this.adminSettingsService.getPricingPolicy();
    const createdAll = [];
    const touchedVenueMap = new Map<string, Types.ObjectId>();

    for (const ground of grounds) {
      const venue = await this.venueRepo.adminFindById(ground.venueId);
      const timezone = venue?.timezone || DEFAULT_TIMEZONE;

      const payloads = buildManualOverrideRulePayloads(dto, timezone, 'ADMIN', adminId, policy);

      for (const payload of payloads) {
        const created = await this.pricingRuleRepo.createWithTenant(ground.tenantId, {
          ...payload,
          groundId: ground._id as Types.ObjectId,
          createdBy: Types.ObjectId.isValid(adminId) ? new Types.ObjectId(adminId) : undefined,
        } as any);
        createdAll.push(created);
      }

      touchedVenueMap.set(ground.venueId.toString(), ground.tenantId);

      await this.auditLog.record({
        actorId: adminId,
        tenantId: ground.tenantId.toString(),
        action: 'ADMIN_MANUAL_SLOT_OVERRIDE_CREATED',
        entity: 'PricingRule',
        entityId: createdAll[createdAll.length - 1]?.id || ground.id,
        after: {
          groundId: ground.id,
          name: dto.name,
          overrideMode: dto.overrideMode,
          durationDays: dto.durationDays,
          windows: dto.timeWindows.length,
        },
        ip,
        userAgent,
      });
    }

    for (const [venueId, tenantId] of touchedVenueMap.entries()) {
      await this.recomputeVenuePricingWithTenant(venueId, tenantId);
    }

    return createdAll;
  }

  async updateRule(
    ruleId: string,
    dto: UpdatePricingRuleDto,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const existing = await this.pricingRuleRepo.findByIdUnscoped(ruleId);
    if (!existing) {
      throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Pricing rule not found' });
    }

    const policy = await this.adminSettingsService.getPricingPolicy();
    const mergedMode =
      dto.adjustmentMode ?? (existing as any).adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE;
    validateRuleFieldsAgainstBounds(
      {
        adjustmentMode: mergedMode,
        pricePaise: dto.pricePaise ?? existing.pricePaise,
        adjustmentBps: dto.adjustmentBps ?? (existing as any).adjustmentBps,
        adjustmentPaise: dto.adjustmentPaise ?? (existing as any).adjustmentPaise,
        minLeadMinutes: dto.minLeadMinutes ?? (existing as any).minLeadMinutes,
        maxLeadMinutes: dto.maxLeadMinutes ?? (existing as any).maxLeadMinutes,
      },
      policy,
    );

    const updateDoc: Record<string, any> = { ...dto };
    if (dto.dates) updateDoc.dates = dto.dates.map(d => new Date(d));
    if (dto.validFrom) updateDoc.validFrom = new Date(dto.validFrom);
    if (dto.validTo) updateDoc.validTo = new Date(dto.validTo);

    const updated = await this.pricingRuleRepo.updateByIdWithTenant(
      ruleId,
      existing.tenantId,
      updateDoc,
    );

    const ground = await this.groundRepo.findByIdUnscoped(existing.groundId);
    const venue = ground ? await this.venueRepo.adminFindById(ground.venueId) : null;

    if (venue && venue.status === VenueStatus.LIVE) {
      const coverage = await this.coverageService.check(
        existing.groundId.toString(),
        existing.tenantId.toString(),
      );
      if (!coverage.covered) {
        await this.pricingRuleRepo.updateByIdWithTenant(ruleId, existing.tenantId, {
          name: existing.name,
          ruleKind: (existing as any).ruleKind,
          dayType: existing.dayType,
          dates: existing.dates,
          startTime: existing.startTime,
          endTime: existing.endTime,
          pricePaise: existing.pricePaise,
          priority: existing.priority,
          active: existing.active,
        });
        throw new BadRequestException({
          code: 'PRICING_COVERAGE_GAP',
          message: 'Rule update creates a pricing gap on a LIVE venue.',
          uncoveredWindows: coverage.uncoveredWindows,
        });
      }
    }

    if (ground) {
      await this.recomputeVenuePricingWithTenant(ground.venueId.toString(), ground.tenantId);
    }

    await this.auditLog.record({
      actorId: adminId,
      tenantId: existing.tenantId.toString(),
      action: 'ADMIN_PRICING_RULE_UPDATED',
      entity: 'PricingRule',
      entityId: existing.id,
      before: { name: existing.name, pricePaise: existing.pricePaise, active: existing.active },
      after: updateDoc,
      ip,
      userAgent,
    });

    return updated;
  }

  async deleteRule(ruleId: string, adminId: string, ip?: string, userAgent?: string) {
    const existing = await this.pricingRuleRepo.findByIdUnscoped(ruleId);
    if (!existing) {
      throw new NotFoundException({ code: 'RULE_NOT_FOUND', message: 'Pricing rule not found' });
    }

    const ground = await this.groundRepo.findByIdUnscoped(existing.groundId);
    const venue = ground ? await this.venueRepo.adminFindById(ground.venueId) : null;

    await this.pricingRuleRepo.deleteByIdWithTenant(ruleId, existing.tenantId);

    if (venue && venue.status === VenueStatus.LIVE) {
      const coverage = await this.coverageService.check(
        existing.groundId.toString(),
        existing.tenantId.toString(),
      );
      if (!coverage.covered) {
        await this.pricingRuleRepo.createWithTenant(existing.tenantId, {
          groundId: existing.groundId,
          name: existing.name,
          ruleKind: (existing as any).ruleKind,
          adjustmentMode: (existing as any).adjustmentMode,
          dayType: existing.dayType,
          daysOfWeek: (existing as any).daysOfWeek,
          dates: existing.dates,
          startTime: existing.startTime,
          endTime: existing.endTime,
          pricePaise: existing.pricePaise,
          adjustmentBps: (existing as any).adjustmentBps,
          adjustmentPaise: (existing as any).adjustmentPaise,
          priority: existing.priority,
          validFrom: existing.validFrom,
          validTo: existing.validTo,
          active: existing.active,
        });
        throw new BadRequestException({
          code: 'PRICING_COVERAGE_GAP',
          message: 'Deleting this rule creates a pricing gap on a LIVE venue.',
          uncoveredWindows: coverage.uncoveredWindows,
        });
      }
    }

    if (ground) {
      await this.recomputeVenuePricingWithTenant(ground.venueId.toString(), ground.tenantId);
    }

    await this.auditLog.record({
      actorId: adminId,
      tenantId: existing.tenantId.toString(),
      action: 'ADMIN_PRICING_RULE_DELETED',
      entity: 'PricingRule',
      entityId: existing.id,
      before: { name: existing.name, ruleKind: (existing as any).ruleKind },
      ip,
      userAgent,
    });

    return { success: true, message: 'Pricing rule deleted' };
  }

  async updateGroundDurations(
    groundId: string,
    dto: UpdateGroundDto,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.groundRepo.findByIdUnscoped(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    const newSessions = dto.allowedSessionDurations ?? ground.allowedSessionDurations;
    const requestedDuration = dto.slotDurationMinutes ?? ground.slotDurationMinutes;
    const newDuration = resolveAlignedBaseDuration(
      requestedDuration,
      newSessions,
      dto.autoAlignBaseGrid,
    );
    const newHours = dto.operatingHours ?? ground.operatingHours;
    const newPackages = dto.sessionPackageDiscounts ?? ground.sessionPackageDiscounts;

    validateSessionDurations(newDuration, newSessions, newPackages as any);

    const updatePayload: Record<string, any> = {};
    if (newDuration !== ground.slotDurationMinutes || dto.slotDurationMinutes !== undefined) {
      updatePayload.slotDurationMinutes = newDuration;
    }
    if (dto.operatingHours !== undefined) {
      updatePayload.operatingHours = dto.operatingHours;
    }
    if (dto.allowedSessionDurations !== undefined) {
      updatePayload.allowedSessionDurations = Array.from(new Set(dto.allowedSessionDurations)).sort(
        (a, b) => a - b,
      );
    }
    if (dto.sessionPackageDiscounts !== undefined) {
      updatePayload.sessionPackageDiscounts = dto.sessionPackageDiscounts.map(p => ({
        ...p,
        active: p.active ?? true,
      }));
    }
    if (dto.minBookingSlots !== undefined) updatePayload.minBookingSlots = dto.minBookingSlots;
    if (dto.maxBookingSlots !== undefined) updatePayload.maxBookingSlots = dto.maxBookingSlots;

    if (newSessions && newSessions.length > 0) {
      const neededMaxSlots = Math.max(...newSessions.map(d => Math.ceil(d / newDuration)));
      const effectiveMax = dto.maxBookingSlots ?? ground.maxBookingSlots ?? 6;
      if (neededMaxSlots > effectiveMax) {
        updatePayload.maxBookingSlots = neededMaxSlots;
      }
    }

    const isScheduleChanging =
      newDuration !== ground.slotDurationMinutes || dto.operatingHours !== undefined;

    if (isScheduleChanging) {
      validateOperatingHours(newHours as any, newDuration, true);

      const conflicts = await this.slotRepo.findFutureConflictingSlots(
        groundId,
        new Date(),
        ground.tenantId,
      );
      if (conflicts.length > 0) {
        throw new ConflictException({
          code: 'FUTURE_SLOT_CHANGE_CONFLICT',
          message: `Cannot change base slot duration while ${conflicts.length} future slot(s) are booked or held.`,
          conflicts: conflicts.map(s => ({
            slotId: s.id,
            startTime: s.startTime,
            endTime: s.endTime,
            status: s.status,
          })),
        });
      }

      return withTransaction(this.connection, async (session: ClientSession) => {
        const updated = await this.groundRepo.updateByIdWithTenant(
          groundId,
          ground.tenantId,
          updatePayload,
          session,
        );

        const now = new Date();
        await this.slotRepo.deleteFutureAvailableSlots(groundId, now, session, ground.tenantId);

        const windowDays = Math.min(ground.advanceBookingDays ?? 14, this.slotWindowDays);
        await this.slotRepo.generateSlots(
          groundId,
          now,
          addDays(now, windowDays),
          session,
          ground.tenantId,
        );

        await this.auditLog.record({
          actorId: adminId,
          tenantId: ground.tenantId.toString(),
          action: 'ADMIN_GROUND_DURATIONS_UPDATED',
          entity: 'Ground',
          entityId: ground.id,
          before: {
            slotDurationMinutes: ground.slotDurationMinutes,
            allowedSessionDurations: ground.allowedSessionDurations,
          },
          after: updatePayload,
          ip,
          userAgent,
        });

        return updated;
      });
    }

    const updated = await this.groundRepo.updateByIdWithTenant(
      groundId,
      ground.tenantId,
      updatePayload,
    );

    await this.auditLog.record({
      actorId: adminId,
      tenantId: ground.tenantId.toString(),
      action: 'ADMIN_GROUND_DURATIONS_UPDATED',
      entity: 'Ground',
      entityId: ground.id,
      before: {
        slotDurationMinutes: ground.slotDurationMinutes,
        allowedSessionDurations: ground.allowedSessionDurations,
      },
      after: updatePayload,
      ip,
      userAgent,
    });

    return updated;
  }

  async simulatePricingPreview(
    groundId: string,
    fromDateStr: string,
    toDateStr: string,
    options?: { simulatedOccupancyPct?: number; sessionDurationMinutes?: number },
  ) {
    const ground = await this.groundRepo.findByIdUnscoped(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }
    const venue = await this.venueRepo.adminFindById(ground.venueId);
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const weekendDays: number[] = (venue as any)?.weekendDays || [0, 6];
    const rules = (await this.pricingRuleRepo.findByGroundUnscoped(groundId)).filter(r => r.active);
    const policy = await this.adminSettingsService.getPricingPolicy();

    const context: PricingResolutionContext = {
      now: new Date(),
      occupancyPct: options?.simulatedOccupancyPct,
      dynamicPricingEnabled: policy.dynamicPricingEnabled,
      minPricePaise: policy.minSlotPricePaise,
      maxPricePaise: policy.maxSlotPricePaise,
      maxSurgeBps: policy.maxSurgeBps,
      maxDiscountBps: policy.maxDiscountBps,
    };

    const grid = buildPricingSimulationGrid({
      ground,
      rules,
      timezone,
      weekendDays,
      fromDateStr,
      toDateStr,
      context,
      sessionDurationMinutes: options?.sessionDurationMinutes,
    });

    return {
      groundId,
      slotDurationMinutes: ground.slotDurationMinutes,
      allowedSessionDurations: ground.allowedSessionDurations?.length
        ? ground.allowedSessionDurations
        : [ground.slotDurationMinutes],
      sessionPackageDiscounts: ground.sessionPackageDiscounts || [],
      from: fromDateStr,
      to: toDateStr,
      grid,
    };
  }

  private async recomputeVenuePricingWithTenant(venueId: string, tenantId: Types.ObjectId) {
    const grounds = await this.groundRepo.adminFindByVenue(venueId);
    if (!grounds.length) return;

    const allPrices: number[] = [];
    for (const g of grounds) {
      const rules = await this.pricingRuleRepo.findByGroundUnscoped(g._id);
      for (const r of rules) {
        if (r.active && r.pricePaise > 0) {
          allPrices.push(r.pricePaise);
        }
      }
    }

    const minPricePaise = allPrices.length ? Math.min(...allPrices) : 0;
    const maxPricePaise = allPrices.length ? Math.max(...allPrices) : 0;
    const sports = Array.from(new Set(grounds.map(g => g.sport)));

    await this.venueRepo.updatePricingSummaryWithTenant(venueId, tenantId, {
      minPricePaise,
      priceRange: { minPaise: minPricePaise, maxPaise: maxPricePaise },
      sports,
    });
  }
}
