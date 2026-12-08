import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import {
  DEFAULT_TIMEZONE,
  PricingAdjustmentMode,
  PricingRuleKind,
  VenueStatus,
} from '@turfhub/shared';
import { PricingRuleRepository } from '../repositories/pricing-rule.repository';
import { GroundRepository } from '../../venues/repositories/ground.repository';
import { VenueRepository } from '../../venues/repositories/venue.repository';
import { PricingCoverageService } from './pricing-coverage.service';
import { PricingHelper, PricingResolutionContext } from '../helpers/pricing.helper';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';
import {
  buildManualOverrideRulePayloads,
  buildPricingSimulationGrid,
  ManualOverrideBuilderInput,
  NormalizedPricingRuleInput,
  RulePolicyBounds,
  validateRuleFieldsAgainstBounds,
} from '../helpers/pricing-rule-builder.helper';

export type CreatePricingRuleDto = NormalizedPricingRuleInput;
export type UpdatePricingRuleDto = Partial<NormalizedPricingRuleInput>;

@Injectable()
export class OwnerPricingService {
  private readonly minPricePaise: number;
  private readonly maxPricePaise: number;

  constructor(
    private readonly pricingRuleRepo: PricingRuleRepository,
    private readonly groundRepo: GroundRepository,
    private readonly venueRepo: VenueRepository,
    private readonly coverageService: PricingCoverageService,
    _pricingHelper: PricingHelper,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
    @Optional() private readonly adminSettingsService?: AdminSettingsService,
  ) {
    this.minPricePaise = Number(this.configService.get('MIN_SLOT_PRICE_PAISE')) || 10000;
    this.maxPricePaise = Number(this.configService.get('MAX_SLOT_PRICE_PAISE')) || 5000000;
  }

  private async getEffectiveBounds(): Promise<
    RulePolicyBounds & {
      allowOwnerDynamicRules: boolean;
      allowOwnerManualOverrides: boolean;
    }
  > {
    if (!this.adminSettingsService) {
      return {
        minSlotPricePaise: this.minPricePaise,
        maxSlotPricePaise: this.maxPricePaise,
        allowOwnerDynamicRules: true,
        allowOwnerManualOverrides: true,
      };
    }
    try {
      const policy = await this.adminSettingsService.getPricingPolicy();
      return {
        minSlotPricePaise: policy.minSlotPricePaise ?? this.minPricePaise,
        maxSlotPricePaise: policy.maxSlotPricePaise ?? this.maxPricePaise,
        maxSurgeBps: policy.maxSurgeBps,
        maxDiscountBps: policy.maxDiscountBps,
        dynamicPricingEnabled: policy.dynamicPricingEnabled,
        allowOwnerDynamicRules: policy.allowOwnerDynamicRules ?? true,
        allowOwnerManualOverrides: policy.allowOwnerManualOverrides ?? true,
      };
    } catch {
      return {
        minSlotPricePaise: this.minPricePaise,
        maxSlotPricePaise: this.maxPricePaise,
        allowOwnerDynamicRules: true,
        allowOwnerManualOverrides: true,
      };
    }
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

    const bounds = await this.getEffectiveBounds();
    try {
      validateRuleFieldsAgainstBounds(
        {
          ...dto,
          adjustmentMode: dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE,
        },
        bounds,
      );
    } catch (err: any) {
      return {
        valid: false,
        error: err?.response?.message || err?.message || 'Invalid pricing rule bounds',
      };
    }

    const overlap = await this.pricingRuleRepo.findOverlappingRule(groundId, {
      dayType: dto.dayType,
      dates: dto.dates,
      startTime: dto.startTime,
      endTime: dto.endTime,
      priority: dto.priority ?? 0,
      ruleKind: dto.ruleKind ?? PricingRuleKind.BASE,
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

    const bounds = await this.getEffectiveBounds();
    const ruleKind = dto.ruleKind ?? PricingRuleKind.BASE;

    if (ruleKind === PricingRuleKind.DYNAMIC && !bounds.allowOwnerDynamicRules) {
      throw new ForbiddenException({
        code: 'OWNER_DYNAMIC_RULES_DISABLED',
        message: 'Dynamic pricing rules are currently restricted to Admin governance.',
      });
    }
    if (ruleKind === PricingRuleKind.MANUAL_OVERRIDE && !bounds.allowOwnerManualOverrides) {
      throw new ForbiddenException({
        code: 'OWNER_MANUAL_OVERRIDES_DISABLED',
        message: 'Manual slot overrides are currently restricted to Admin governance.',
      });
    }

    validateRuleFieldsAgainstBounds(
      {
        ...dto,
        adjustmentMode: dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE,
      },
      bounds,
    );

    const overlap = await this.pricingRuleRepo.findOverlappingRule(groundId, {
      dayType: dto.dayType,
      dates: dto.dates,
      startTime: dto.startTime,
      endTime: dto.endTime,
      priority: dto.priority ?? 0,
      ruleKind,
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
      ruleKind,
      adjustmentMode: dto.adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE,
      dayType: dto.dayType,
      daysOfWeek: dto.daysOfWeek || [],
      dates: dto.dates || [],
      startTime: dto.startTime,
      endTime: dto.endTime,
      pricePaise: dto.pricePaise ?? 0,
      adjustmentBps: dto.adjustmentBps,
      adjustmentPaise: dto.adjustmentPaise,
      stackMode: dto.stackMode,
      priority: dto.priority ?? 0,
      occupancyThresholdPct: dto.occupancyThresholdPct,
      minLeadMinutes: dto.minLeadMinutes,
      maxLeadMinutes: dto.maxLeadMinutes,
      overrideMode: dto.overrideMode,
      overrideDays: dto.overrideDays,
      lockPrice: dto.lockPrice ?? true,
      mergeSlots: Boolean(dto.mergeSlots),
      reason: dto.reason,
      managedByRole: 'OWNER',
      createdBy: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : undefined,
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
      after: {
        name: rule.name,
        groundId,
        ruleKind: rule.ruleKind,
        pricePaise: rule.pricePaise,
      },
      ip,
      userAgent,
    });

    return rule;
  }

  async createManualOverride(
    groundId: string,
    dto: ManualOverrideBuilderInput,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    const bounds = await this.getEffectiveBounds();
    if (!bounds.allowOwnerManualOverrides) {
      throw new ForbiddenException({
        code: 'OWNER_MANUAL_OVERRIDES_DISABLED',
        message: 'Manual slot overrides are currently restricted to Admin governance.',
      });
    }

    const venue = await this.venueRepo.findById(ground.venueId.toString());
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;

    const payloads = buildManualOverrideRulePayloads(dto, timezone, 'OWNER', userId, bounds);

    const created = [];
    for (const p of payloads) {
      const rule = await this.pricingRuleRepo.create({
        ...p,
        groundId: new Types.ObjectId(groundId),
        createdBy: Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : undefined,
      } as any);
      created.push(rule);
    }

    await this.recomputeVenuePricing(ground.venueId.toString());

    await this.auditLog.record({
      actorId: userId,
      tenantId: ground.tenantId.toString(),
      action: 'MANUAL_SLOT_OVERRIDE_CREATED',
      entity: 'PricingRule',
      entityId: created[0]?.id || groundId,
      after: {
        groundId,
        overrideMode: dto.overrideMode,
        count: created.length,
        name: dto.name,
      },
      ip,
      userAgent,
    });

    return created;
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

    if ((rule as any).managedByRole === 'ADMIN') {
      throw new ForbiddenException({
        code: 'ADMIN_RULE_PROTECTED',
        message:
          'This pricing rule was configured by Super-Admin and can only be edited from Admin Console.',
      });
    }

    const ground = await this.groundRepo.findById(rule.groundId.toString());
    const venue = ground ? await this.venueRepo.findById(ground.venueId.toString()) : null;
    const bounds = await this.getEffectiveBounds();

    const effectiveMode =
      dto.adjustmentMode ?? (rule as any).adjustmentMode ?? PricingAdjustmentMode.FIXED_PAISE;
    validateRuleFieldsAgainstBounds(
      {
        adjustmentMode: effectiveMode,
        pricePaise: dto.pricePaise ?? rule.pricePaise,
        adjustmentBps: dto.adjustmentBps ?? (rule as any).adjustmentBps,
        adjustmentPaise: dto.adjustmentPaise ?? (rule as any).adjustmentPaise,
        minLeadMinutes: dto.minLeadMinutes ?? (rule as any).minLeadMinutes,
        maxLeadMinutes: dto.maxLeadMinutes ?? (rule as any).maxLeadMinutes,
      },
      bounds,
    );

    const merged = {
      dayType: dto.dayType ?? rule.dayType,
      dates: dto.dates ?? rule.dates,
      startTime: dto.startTime ?? rule.startTime,
      endTime: dto.endTime ?? rule.endTime,
      priority: dto.priority ?? rule.priority,
      ruleKind: dto.ruleKind ?? (rule as any).ruleKind ?? PricingRuleKind.BASE,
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
        await this.pricingRuleRepo.findByIdAndUpdate(ruleId, {
          $set: {
            name: rule.name,
            ruleKind: (rule as any).ruleKind,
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

    if ((rule as any).managedByRole === 'ADMIN') {
      throw new ForbiddenException({
        code: 'ADMIN_RULE_PROTECTED',
        message:
          'This pricing rule was configured by Super-Admin and can only be deleted from Admin Console.',
      });
    }

    const ground = await this.groundRepo.findById(rule.groundId.toString());
    const venue = ground ? await this.venueRepo.findById(ground.venueId.toString()) : null;

    await this.pricingRuleRepo.deleteById(ruleId);

    if (venue && venue.status === VenueStatus.LIVE) {
      const coverage = await this.coverageService.check(rule.groundId.toString());
      if (!coverage.covered) {
        await this.pricingRuleRepo.create({
          _id: rule._id,
          tenantId: rule.tenantId,
          groundId: rule.groundId,
          name: rule.name,
          ruleKind: (rule as any).ruleKind,
          adjustmentMode: (rule as any).adjustmentMode,
          dayType: rule.dayType,
          daysOfWeek: (rule as any).daysOfWeek,
          dates: rule.dates,
          startTime: rule.startTime,
          endTime: rule.endTime,
          pricePaise: rule.pricePaise,
          adjustmentBps: (rule as any).adjustmentBps,
          adjustmentPaise: (rule as any).adjustmentPaise,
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

  async pricingPreview(
    groundId: string,
    fromDateStr: string,
    toDateStr: string,
    options?: { simulatedOccupancyPct?: number; sessionDurationMinutes?: number },
  ) {
    const ground = await this.groundRepo.findById(groundId);
    if (!ground) {
      throw new NotFoundException({ code: 'GROUND_NOT_FOUND', message: 'Ground not found' });
    }

    const venue = await this.venueRepo.findById(ground.venueId.toString());
    const timezone = venue?.timezone || DEFAULT_TIMEZONE;
    const weekendDays: number[] = (venue as any)?.weekendDays || [0, 6];
    const rules = await this.pricingRuleRepo.findActiveByGround(groundId);
    const bounds = await this.getEffectiveBounds();

    const context: PricingResolutionContext = {
      now: new Date(),
      occupancyPct: options?.simulatedOccupancyPct,
      dynamicPricingEnabled: bounds.dynamicPricingEnabled,
      minPricePaise: bounds.minSlotPricePaise,
      maxPricePaise: bounds.maxSlotPricePaise,
      maxSurgeBps: bounds.maxSurgeBps,
      maxDiscountBps: bounds.maxDiscountBps,
    };

    const previewGrid = buildPricingSimulationGrid({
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
      allowedSessionDurations: ground.allowedSessionDurations || [ground.slotDurationMinutes || 60],
      sessionPackageDiscounts: ground.sessionPackageDiscounts || [],
      from: fromDateStr,
      to: toDateStr,
      grid: previewGrid,
    };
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
