import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DEFAULT_COMMISSION_BPS } from '@turfhub/shared';
import { defaultPackRegistry } from '@turfhub/scoring-engine';
import { RedisService } from '../../../database/redis.service';
import { AuditLogService } from './audit-log.service';
import {
  ADMIN_SETTINGS_GLOBAL_KEY,
  AdminSetting,
  AdminSettingDocument,
  GlobalPricingPolicy,
  createDefaultGlobalPricingPolicy,
} from '../schemas/admin-settings.schema';
import { UpdateAdminSettingsDto } from '../dto/admin-settings.dto';

export const SCORING_ENABLED_PACKS_KEY = 'scoring.enabledPacks';
export const ADMIN_SETTINGS_CACHE_KEY = 'admin:settings:global:v1';
const MEMORY_CACHE_TTL_MS = 30_000;
const REDIS_CACHE_TTL_SEC = 300;

export interface AdminSettingsView {
  defaultCommissionBps: number;
  refundThresholdPaise: number;
  transferHoldHours: number;
  maintenanceMode: boolean;
  scoring: {
    enabledPacks: string[];
  };
  pricingPolicy: GlobalPricingPolicy;
  updatedAt?: string;
}

@Injectable()
export class AdminSettingsService {
  private memoryCache: { value: AdminSettingsView; expiresAt: number } | null = null;

  constructor(
    @InjectModel(AdminSetting.name)
    private readonly settingModel: Model<AdminSettingDocument>,
    private readonly auditLog: AuditLogService,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  private getRegisteredPackIds(): string[] {
    return defaultPackRegistry.list().map(item => item.sportId);
  }

  private toView(doc: Partial<AdminSetting> | null | undefined): AdminSettingsView {
    const allRegistered = this.getRegisteredPackIds();
    const enabledPacks = Array.isArray(doc?.scoringEnabledPacks)
      ? doc.scoringEnabledPacks.map(s => String(s).toUpperCase())
      : allRegistered;
    const defaults = createDefaultGlobalPricingPolicy();
    const policy = doc?.pricingPolicy;

    return {
      defaultCommissionBps: doc?.defaultCommissionBps ?? DEFAULT_COMMISSION_BPS,
      refundThresholdPaise: doc?.refundThresholdPaise ?? 100_000,
      transferHoldHours: doc?.transferHoldHours ?? 24,
      maintenanceMode: doc?.maintenanceMode ?? false,
      scoring: {
        enabledPacks,
      },
      pricingPolicy: {
        dynamicPricingEnabled: policy?.dynamicPricingEnabled ?? defaults.dynamicPricingEnabled,
        minSlotPricePaise: policy?.minSlotPricePaise ?? defaults.minSlotPricePaise,
        maxSlotPricePaise: policy?.maxSlotPricePaise ?? defaults.maxSlotPricePaise,
        maxSurgeBps: policy?.maxSurgeBps ?? defaults.maxSurgeBps,
        maxDiscountBps: policy?.maxDiscountBps ?? defaults.maxDiscountBps,
        allowOwnerDynamicRules: policy?.allowOwnerDynamicRules ?? defaults.allowOwnerDynamicRules,
        allowOwnerManualOverrides:
          policy?.allowOwnerManualOverrides ?? defaults.allowOwnerManualOverrides,
        defaultAllowedSessionDurations: Array.isArray(policy?.defaultAllowedSessionDurations)
          ? policy.defaultAllowedSessionDurations
          : defaults.defaultAllowedSessionDurations,
      },
      ...(doc?.updatedAt ? { updatedAt: new Date(doc.updatedAt).toISOString() } : {}),
    };
  }

  async getPricingPolicy(): Promise<GlobalPricingPolicy> {
    const settings = await this.getSettings();
    return settings.pricingPolicy;
  }

  async invalidateCache(): Promise<void> {
    this.memoryCache = null;
    if (this.redisService) {
      await this.redisService.del(ADMIN_SETTINGS_CACHE_KEY).catch(() => {});
    }
  }

  async getSettings(): Promise<AdminSettingsView> {
    if (this.memoryCache && Date.now() < this.memoryCache.expiresAt) {
      return this.memoryCache.value;
    }

    if (this.redisService) {
      try {
        const cachedRaw = await this.redisService.get(ADMIN_SETTINGS_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as AdminSettingsView;
          this.memoryCache = { value: parsed, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS };
          return parsed;
        }
      } catch {
        // Ignore corrupt/unavailable cache
      }
    }

    const doc = await this.settingModel.findOne({ key: ADMIN_SETTINGS_GLOBAL_KEY }).lean().exec();

    const view = this.toView(doc);
    this.memoryCache = { value: view, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS };
    if (this.redisService) {
      await this.redisService
        .set(ADMIN_SETTINGS_CACHE_KEY, JSON.stringify(view), REDIS_CACHE_TTL_SEC)
        .catch(() => {});
    }
    return view;
  }

  async getEnabledPacks(): Promise<string[]> {
    const settings = await this.getSettings();
    return settings.scoring.enabledPacks;
  }

  async getDisabledPacksSet(): Promise<Set<string>> {
    const allRegistered = this.getRegisteredPackIds();
    const enabled = new Set(await this.getEnabledPacks());
    const disabled = new Set<string>();
    for (const id of allRegistered) {
      if (!enabled.has(id)) {
        disabled.add(id);
      }
    }
    return disabled;
  }

  async isPackEnabled(packId: string): Promise<boolean> {
    const enabled = await this.getEnabledPacks();
    return enabled.includes(packId.toUpperCase());
  }

  async isMaintenanceMode(): Promise<boolean> {
    const settings = await this.getSettings();
    return settings.maintenanceMode;
  }

  async updateSettings(
    dto: UpdateAdminSettingsDto,
    adminUserId: string,
    meta?: { ip?: string; userAgent?: string },
  ): Promise<AdminSettingsView> {
    const before = await this.getSettings();
    const $set: Record<string, unknown> = {
      key: ADMIN_SETTINGS_GLOBAL_KEY,
    };

    if (dto.defaultCommissionBps !== undefined) {
      $set.defaultCommissionBps = dto.defaultCommissionBps;
    }
    if (dto.refundThresholdPaise !== undefined) {
      $set.refundThresholdPaise = dto.refundThresholdPaise;
    }
    if (dto.transferHoldHours !== undefined) {
      $set.transferHoldHours = dto.transferHoldHours;
    }
    if (dto.maintenanceMode !== undefined) {
      $set.maintenanceMode = dto.maintenanceMode;
    }
    if (dto.scoring?.enabledPacks !== undefined) {
      const registered = new Set(this.getRegisteredPackIds());
      const normalized = Array.from(
        new Set(dto.scoring.enabledPacks.map(p => String(p).trim().toUpperCase())),
      );
      for (const id of normalized) {
        if (!registered.has(id)) {
          throw new BadRequestException({
            code: 'UNKNOWN_SPORT_PACK',
            messageKey: 'scoring.errors.unknownSportPack',
            packId: id,
          });
        }
      }
      $set.scoringEnabledPacks = normalized;
    }
    if (dto.pricingPolicy) {
      const mergedPolicy: GlobalPricingPolicy = {
        ...before.pricingPolicy,
        ...dto.pricingPolicy,
      };
      if (mergedPolicy.minSlotPricePaise > mergedPolicy.maxSlotPricePaise) {
        throw new BadRequestException({
          code: 'INVALID_PRICE_BOUNDS',
          message: 'Minimum slot price cannot exceed maximum slot price.',
        });
      }
      $set.pricingPolicy = mergedPolicy;
    }
    if (Types.ObjectId.isValid(adminUserId)) {
      $set.updatedBy = new Types.ObjectId(adminUserId);
    }

    const updated = await this.settingModel
      .findOneAndUpdate(
        { key: ADMIN_SETTINGS_GLOBAL_KEY },
        {
          $set,
          $setOnInsert: {
            ...(dto.defaultCommissionBps === undefined
              ? { defaultCommissionBps: before.defaultCommissionBps }
              : {}),
            ...(dto.refundThresholdPaise === undefined
              ? { refundThresholdPaise: before.refundThresholdPaise }
              : {}),
            ...(dto.transferHoldHours === undefined
              ? { transferHoldHours: before.transferHoldHours }
              : {}),
            ...(dto.maintenanceMode === undefined
              ? { maintenanceMode: before.maintenanceMode }
              : {}),
          },
        },
        { upsert: true, new: true },
      )
      .lean()
      .exec();

    await this.invalidateCache();
    const after = this.toView(updated);
    this.memoryCache = { value: after, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS };
    if (this.redisService) {
      await this.redisService
        .set(ADMIN_SETTINGS_CACHE_KEY, JSON.stringify(after), REDIS_CACHE_TTL_SEC)
        .catch(() => {});
    }

    await this.auditLog.record({
      actorId: adminUserId,
      action: 'ADMIN_SETTINGS_UPDATED',
      entity: 'AdminSetting',
      entityId: ADMIN_SETTINGS_GLOBAL_KEY,
      before: {
        defaultCommissionBps: before.defaultCommissionBps,
        refundThresholdPaise: before.refundThresholdPaise,
        transferHoldHours: before.transferHoldHours,
        maintenanceMode: before.maintenanceMode,
        [SCORING_ENABLED_PACKS_KEY]: before.scoring.enabledPacks,
      },
      after: {
        defaultCommissionBps: after.defaultCommissionBps,
        refundThresholdPaise: after.refundThresholdPaise,
        transferHoldHours: after.transferHoldHours,
        maintenanceMode: after.maintenanceMode,
        [SCORING_ENABLED_PACKS_KEY]: after.scoring.enabledPacks,
        reason: dto.reason,
      },
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return after;
  }
}
