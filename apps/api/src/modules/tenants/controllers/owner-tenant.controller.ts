import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Patch,
  Post,
  Headers,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OwnerTenantService } from '../services/owner-tenant.service';
import { TenantReadinessService } from '../services/tenant-readiness.service';
import { RegisterTenantDto } from '../dto/register-tenant.dto';
import { UpdateTenantDto } from '../dto/update-tenant.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { TenantRole } from '@turfhub/shared';
import { getRequiredTenantId } from '../../../common/tenant/tenant-context';

@ApiTags('owner')
@ApiBearerAuth('firebase-auth')
@Controller('owner')
export class OwnerTenantController {
  constructor(
    private readonly ownerTenantService: OwnerTenantService,
    private readonly readinessService: TenantReadinessService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 3600000 } }) // 5 registrations per hour
  @ApiOperation({
    summary: 'Self-register a new sports turf business',
    description:
      'Creates a tenant in PENDING status, assigns OWNER membership and role to the authenticated user with a verified phone, and records the terms agreement in a single transaction.',
  })
  @ApiResponse({ status: 201, description: 'Tenant registered successfully' })
  async registerTenant(
    @CurrentUser('userId') userId: string,
    @Body() dto: RegisterTenantDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.ownerTenantService.registerTenant(userId, dto, ip, userAgent);
  }

  @Get('tenant')
  @RequireTenant()
  @TenantRoles(TenantRole.OWNER, TenantRole.MANAGER)
  @ApiOperation({ summary: 'Get current tenant business profile' })
  @ApiResponse({ status: 200, description: 'Tenant business profile' })
  async getTenantProfile() {
    const tenantId = getRequiredTenantId();
    return this.ownerTenantService.getTenantProfile(tenantId);
  }

  @Patch('tenant')
  @RequireTenant()
  @TenantRoles(TenantRole.OWNER)
  @ApiOperation({
    summary: 'Update tenant business profile',
    description:
      'Whitelisted updates to commercial profile (name, contact phone, contact email, city, state)',
  })
  @ApiResponse({ status: 200, description: 'Profile updated' })
  async updateTenantProfile(@CurrentUser('userId') userId: string, @Body() dto: UpdateTenantDto) {
    const tenantId = getRequiredTenantId();
    return this.ownerTenantService.updateTenantProfile(tenantId, dto, userId);
  }

  @Get('onboarding')
  @RequireTenant()
  @ApiOperation({
    summary: 'Get tenant onboarding readiness checklist',
    description: 'Returns step-by-step progress towards going live and accepting bookings',
  })
  @ApiResponse({ status: 200, description: 'Checklist details' })
  async getOnboardingChecklist() {
    const tenantId = getRequiredTenantId();
    return this.readinessService.getOnboardingChecklist(tenantId);
  }
}
