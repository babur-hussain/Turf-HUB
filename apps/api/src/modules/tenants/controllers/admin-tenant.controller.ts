import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Patch,
  Post,
  Query,
  Headers,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AdminTenantService } from '../services/admin-tenant.service';
import { AdminTenantQueryDto } from '../dto/admin-tenant-query.dto';
import { RejectTenantDto } from '../dto/reject-tenant.dto';
import { CommissionOverrideDto } from '../dto/commission-override.dto';
import { UpdateTenantFeaturesDto } from '../dto/update-features.dto';
import { UserRole } from '@turfhub/shared';

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/tenants')
export class AdminTenantController {
  constructor(private readonly adminTenantService: AdminTenantService) {}

  @Get()
  @ApiOperation({ summary: 'List all tenants (Admin only)' })
  @ApiResponse({ status: 200, description: 'Paginated tenant list' })
  async listTenants(@Query() query: AdminTenantQueryDto) {
    return this.adminTenantService.listTenants(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get complete tenant details with short-lived presigned document URLs (Admin only)',
    description:
      'Retrieves complete tenant record and converts KYC documents to 5-minute presigned GET URLs. Every document view writes an audit log.',
  })
  @ApiResponse({ status: 200, description: 'Tenant details' })
  async getTenantDetails(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.getTenantDetails(tenantId, adminId, ip, userAgent);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve tenant and mark KYC verified (Admin only)',
    description:
      'Transitions tenant to ACTIVE and KYC to VERIFIED. Requires uploaded KYC documents.',
  })
  @ApiResponse({ status: 200, description: 'Tenant approved' })
  async approveTenant(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.approveTenant(tenantId, adminId, ip, userAgent);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject tenant KYC with reason (Admin only)',
    description: 'Transitions KYC to REJECTED and records reason visible to owner.',
  })
  @ApiResponse({ status: 200, description: 'Tenant rejected' })
  async rejectTenant(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Body() dto: RejectTenantDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.rejectTenant(tenantId, dto.reason, adminId, ip, userAgent);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Suspend tenant (Admin only)',
    description: 'Transitions status to SUSPENDED and emits event to pause all associated venues.',
  })
  @ApiResponse({ status: 200, description: 'Tenant suspended' })
  async suspendTenant(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Body() dto: RejectTenantDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.suspendTenant(tenantId, dto.reason, adminId, ip, userAgent);
  }

  @Post(':id/unsuspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Unsuspend tenant (Admin only)',
    description: 'Transitions status to ACTIVE.',
  })
  @ApiResponse({ status: 200, description: 'Tenant unsuspended' })
  async unsuspendTenant(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.unsuspendTenant(tenantId, adminId, ip, userAgent);
  }

  @Patch(':id/commission')
  @ApiOperation({
    summary: 'Override platform commission for tenant (Admin only)',
    description:
      'Allowed only when ALLOW_COMMISSION_OVERRIDE=true. Applies strictly to future bookings.',
  })
  @ApiResponse({ status: 200, description: 'Commission updated' })
  async overrideCommission(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Body() dto: CommissionOverrideDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.overrideCommission(
      tenantId,
      dto.commissionBps,
      adminId,
      ip,
      userAgent,
    );
  }

  @Patch(':id/features')
  @ApiOperation({ summary: 'Toggle tenant feature flags (Admin only)' })
  @ApiResponse({ status: 200, description: 'Tenant features updated' })
  async updateFeatures(
    @CurrentUser('userId') adminId: string,
    @Param('id') tenantId: string,
    @Body() dto: UpdateTenantFeaturesDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminTenantService.updateFeatures(tenantId, dto, adminId, ip, userAgent);
  }
}
