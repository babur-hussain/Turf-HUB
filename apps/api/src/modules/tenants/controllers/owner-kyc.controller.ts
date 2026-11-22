import { Body, Controller, Get, HttpCode, HttpStatus, Ip, Post, Headers } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OwnerKycService } from '../services/owner-kyc.service';
import { KycUploadUrlDto } from '../dto/kyc-upload-url.dto';
import { ConfirmDocumentDto } from '../dto/confirm-document.dto';
import { SubmitKycDto } from '../dto/submit-kyc.dto';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { TenantRole } from '@turfhub/shared';
import { getRequiredTenantId } from '../../../common/tenant/tenant-context';

@ApiTags('owner')
@ApiBearerAuth('firebase-auth')
@RequireTenant()
@TenantRoles(TenantRole.OWNER, TenantRole.MANAGER)
@Controller('owner')
export class OwnerKycController {
  constructor(private readonly kycService: OwnerKycService) {}

  @Post('kyc/upload-url')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 3600000 } }) // 20 per hour
  @ApiOperation({
    summary: 'Request presigned S3 PUT URL for KYC document',
    description:
      'Generates a 5-minute presigned PUT URL for PAN_CARD, ID_PROOF, ADDRESS_PROOF, CANCELLED_CHEQUE, GST_CERT, VENUE_PROOF (max 5 MB).',
  })
  @ApiResponse({ status: 200, description: 'Presigned PUT URL generated' })
  async createUploadUrl(@Body() dto: KycUploadUrlDto) {
    const tenantId = getRequiredTenantId();
    return this.kycService.createUploadUrl(tenantId, dto);
  }

  @Post('kyc/documents')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm uploaded KYC document',
    description:
      'Verifies uploaded S3 key prefix, checks existence & size via HEAD, and records document.',
  })
  @ApiResponse({ status: 200, description: 'Document verified and recorded' })
  async confirmDocument(@Body() dto: ConfirmDocumentDto) {
    const tenantId = getRequiredTenantId();
    return this.kycService.confirmDocument(tenantId, dto);
  }

  @Post('kyc/submit')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 3600000 } }) // 10 per hour
  @ApiOperation({
    summary: 'Submit complete KYC and create Razorpay Route linked account',
    description:
      'Validates PAN/IFSC/GSTIN formats, confirms required documents, creates or updates the Razorpay Route linked account, and stores strictly masked last-4 identifiers.',
  })
  @ApiResponse({ status: 200, description: 'KYC submitted and linked account created' })
  async submitKyc(
    @CurrentUser('userId') userId: string,
    @Body() dto: SubmitKycDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const tenantId = getRequiredTenantId();
    return this.kycService.submitKyc(tenantId, dto, userId, ip, userAgent);
  }

  @Get('payout-account')
  @ApiOperation({
    summary: 'View settlement payout account details',
    description: 'Displays masked bank account (last 4), IFSC, status, and settlement mode.',
  })
  @ApiResponse({ status: 200, description: 'Payout account details' })
  async getPayoutAccount() {
    const tenantId = getRequiredTenantId();
    return this.kycService.getPayoutAccount(tenantId);
  }
}
