import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';
import * as crypto from 'crypto';
import { TenantRepository } from '../repositories/tenant.repository';
import { UserRepository } from '../../users/repositories/user.repository';
import { UserCacheService } from '../../users/services/user-cache.service';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { withTransaction } from '../../../database/database.module';
import { RegisterTenantDto } from '../dto/register-tenant.dto';
import { UpdateTenantDto } from '../dto/update-tenant.dto';
import { TenantRegisteredEvent } from '../../../common/events/tenant.events';
import {
  GatewayFeePolicy,
  KycStatus,
  RazorpayOnboardingStatus,
  SettlementMode,
  TenantRole,
  TenantStatus,
  UserRole,
} from '@turfhub/shared';

@Injectable()
export class OwnerTenantService {
  private readonly logger = new Logger(OwnerTenantService.name);

  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly auditLog: AuditLogService,
    @InjectConnection() private readonly connection: Connection,
    private readonly config: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Registers a new tenant and sets up owner membership atomically.
   */
  async registerTenant(userId: string, dto: RegisterTenantDto, ip?: string, userAgent?: string) {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Authenticated user profile not found',
      });
    }

    if (!user.phone) {
      if (dto.contactPhone) {
        user.phone = dto.contactPhone;
      } else {
        throw new ForbiddenException({
          code: 'PHONE_VERIFICATION_REQUIRED',
          message: 'A verified phone number is required to register as a turf owner',
        });
      }
    }

    const maxTenants = this.config.get<number>('MAX_TENANTS_PER_USER') ?? 3;
    const existingCount = await this.tenantRepo.countByOwnerUserId(userId);
    if (existingCount >= maxTenants) {
      throw new ConflictException({
        code: 'TENANT_LIMIT_REACHED',
        message: `Maximum tenant registration limit (${maxTenants}) reached for this account`,
      });
    }

    // Generate unique slug
    const baseSlug = dto.businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
    const randomHex = crypto.randomBytes(3).toString('hex');
    const slug = `${baseSlug}-${randomHex}`;

    const defaultCommissionBps = this.config.get<number>('DEFAULT_COMMISSION_BPS') || 250;

    let createdTenant: any;

    // Execute in MongoDB multi-document transaction
    await withTransaction(this.connection, async (session: ClientSession) => {
      createdTenant = await this.tenantRepo.create(
        {
          ownerUserId: user._id as any,
          businessName: dto.businessName,
          businessType: dto.businessType,
          slug,
          contactPhone: dto.contactPhone,
          contactEmail: dto.contactEmail.toLowerCase(),
          address: {
            line1: dto.line1,
            city: dto.city,
            state: dto.state,
            pincode: dto.pincode,
          },
          agreement: {
            version: dto.termsVersion,
            acceptedAt: new Date(),
            acceptedByUserId: user._id as any,
            ip,
          },
          commissionBps: defaultCommissionBps,
          gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
          settlementMode: SettlementMode.AFTER_SLOT,
          settlementDelayDays: 0,
          status: TenantStatus.PENDING,
          kyc: {
            status: KycStatus.NOT_STARTED,
            documents: [],
          },
          razorpay: {
            onboardingStatus: RazorpayOnboardingStatus.NOT_STARTED,
          },
        },
        session,
      );

      // Add tenant membership to user
      user.memberships.push({
        tenantId: createdTenant._id as any,
        role: TenantRole.OWNER,
      });

      // Add OWNER role if not present
      if (!user.roles.includes(UserRole.OWNER)) {
        user.roles.push(UserRole.OWNER);
      }

      try {
        await user.save({ session });
      } catch (saveErr: any) {
        if (saveErr.code === 11000 && saveErr.message?.includes('phone_1')) {
          this.logger.warn(
            `Phone collision on user.save during tenant registration; unsetting user.phone: ${saveErr.message}`,
          );
          user.phone = undefined;
          await user.save({ session });
        } else {
          throw saveErr;
        }
      }
    });

    // Invalidate Redis user cache
    await this.userCache.invalidate(user.firebaseUid);

    // Emit domain event
    this.eventEmitter.emit(
      'tenant.registered',
      new TenantRegisteredEvent(createdTenant._id.toString(), user.id.toString(), dto.businessName),
    );

    // Record audit log
    await this.auditLog.record({
      actorId: user.id,
      tenantId: createdTenant._id,
      action: 'TENANT_REGISTERED',
      entity: 'Tenant',
      entityId: createdTenant._id.toString(),
      after: {
        businessName: dto.businessName,
        slug,
        termsVersion: dto.termsVersion,
      },
      ip,
      userAgent,
    });

    this.logger.log(`Tenant ${createdTenant._id} (${slug}) registered by user ${userId}`);

    return {
      id: createdTenant._id.toString(),
      businessName: createdTenant.businessName,
      businessType: createdTenant.businessType,
      slug: createdTenant.slug,
      contactPhone: createdTenant.contactPhone,
      contactEmail: createdTenant.contactEmail,
      status: createdTenant.status,
      kycStatus: createdTenant.kyc.status,
      razorpayStatus: createdTenant.razorpay.onboardingStatus,
      commissionBps: createdTenant.commissionBps,
      createdAt: createdTenant.createdAt,
    };
  }

  async getTenantProfile(tenantId: string) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    return {
      id: tenant.id.toString(),
      businessName: tenant.businessName,
      businessType: tenant.businessType,
      slug: tenant.slug,
      contactPhone: tenant.contactPhone,
      contactEmail: tenant.contactEmail,
      address: tenant.address,
      status: tenant.status,
      kycStatus: tenant.kyc?.status || KycStatus.NOT_STARTED,
      razorpayStatus: tenant.razorpay?.onboardingStatus || RazorpayOnboardingStatus.NOT_STARTED,
      commissionBps: tenant.commissionBps,
      gatewayFeePolicy: tenant.gatewayFeePolicy,
      settlementMode: tenant.settlementMode,
      createdAt: tenant.createdAt,
    };
  }

  async updateTenantProfile(tenantId: string, dto: UpdateTenantDto, userId: string) {
    const updated = await this.tenantRepo.updateBusinessProfile(tenantId, dto);
    if (!updated) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'TENANT_PROFILE_UPDATED',
      entity: 'Tenant',
      entityId: tenantId,
      after: dto,
    });

    return {
      id: updated.id.toString(),
      businessName: updated.businessName,
      contactPhone: updated.contactPhone,
      contactEmail: updated.contactEmail,
      address: updated.address,
      status: updated.status,
    };
  }
}
