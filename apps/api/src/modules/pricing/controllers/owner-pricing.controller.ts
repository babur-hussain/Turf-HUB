import { Controller, Post, Get, Patch, Delete, Param, Body, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { TenantRole } from '@turfhub/shared';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { OwnerPricingService } from '../services/owner-pricing.service';
import {
  CreatePricingRuleDto,
  UpdatePricingRuleDto,
  PricingPreviewQueryDto,
  CreateManualOverrideDto,
} from '../dto/pricing.dto';

@ApiTags('Owner Pricing')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Tenant ID context' })
@RequireTenant()
@TenantRoles(TenantRole.OWNER, TenantRole.MANAGER)
@Controller('owner')
export class OwnerPricingController {
  constructor(private readonly pricingService: OwnerPricingService) {}

  @Post('grounds/:groundId/pricing-rules')
  @ApiOperation({ summary: 'Create a pricing rule for a ground' })
  @ApiResponse({ status: 201, description: 'Pricing rule created' })
  async createPricingRule(
    @Param('groundId') groundId: string,
    @Body() dto: CreatePricingRuleDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    const parsedDates = dto.dates ? dto.dates.map(d => new Date(d)) : undefined;
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : undefined;
    const validTo = dto.validTo ? new Date(dto.validTo) : undefined;

    return this.pricingService.createPricingRule(
      groundId,
      { ...dto, dates: parsedDates, validFrom, validTo },
      userId,
      ip,
      userAgent,
    );
  }

  @Get('grounds/:groundId/pricing-rules')
  @ApiOperation({ summary: 'List all pricing rules for a ground' })
  @ApiResponse({ status: 200, description: 'List of pricing rules' })
  async getPricingRules(@Param('groundId') groundId: string) {
    return this.pricingService.getPricingRules(groundId);
  }

  @Patch('pricing-rules/:ruleId')
  @ApiOperation({ summary: 'Update a pricing rule (validates coverage on LIVE venues)' })
  @ApiResponse({ status: 200, description: 'Pricing rule updated' })
  async updatePricingRule(
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdatePricingRuleDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    const parsedDates = dto.dates ? dto.dates.map(d => new Date(d)) : undefined;
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : undefined;
    const validTo = dto.validTo ? new Date(dto.validTo) : undefined;

    return this.pricingService.updatePricingRule(
      ruleId,
      { ...dto, dates: parsedDates, validFrom, validTo },
      userId,
      ip,
      userAgent,
    );
  }

  @Delete('pricing-rules/:ruleId')
  @ApiOperation({ summary: 'Delete a pricing rule' })
  @ApiResponse({ status: 200, description: 'Pricing rule deleted' })
  async deletePricingRule(@Param('ruleId') ruleId: string, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.pricingService.deletePricingRule(ruleId, userId, ip, userAgent);
  }

  @Post('grounds/:groundId/manual-overrides')
  @ApiOperation({
    summary: 'Create permanent or temporary (N-day / date-range) manual slot price override',
  })
  @ApiResponse({ status: 201, description: 'Manual slot override(s) created' })
  async createManualOverride(
    @Param('groundId') groundId: string,
    @Body() dto: CreateManualOverrideDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.pricingService.createManualOverride(groundId, dto, userId, ip, userAgent);
  }

  @Get('grounds/:groundId/pricing-preview')
  @ApiOperation({ summary: 'Preview resolved prices grid for date range' })
  @ApiResponse({ status: 200, description: 'Pricing preview grid' })
  async pricingPreview(
    @Param('groundId') groundId: string,
    @Query() query: PricingPreviewQueryDto,
  ) {
    const simulatedOccupancyPct =
      query.simulatedOccupancyPct !== undefined ? Number(query.simulatedOccupancyPct) : undefined;
    const sessionDurationMinutes =
      query.sessionDurationMinutes !== undefined ? Number(query.sessionDurationMinutes) : undefined;
    return this.pricingService.pricingPreview(groundId, query.from, query.to, {
      simulatedOccupancyPct: Number.isFinite(simulatedOccupancyPct)
        ? simulatedOccupancyPct
        : undefined,
      sessionDurationMinutes: Number.isFinite(sessionDurationMinutes)
        ? sessionDurationMinutes
        : undefined,
    });
  }

  @Post('grounds/:groundId/pricing-rules/validate')
  @ApiOperation({ summary: 'Dry-run validation of a pricing rule without saving' })
  @ApiResponse({ status: 200, description: 'Validation outcome' })
  async validatePricingRule(
    @Param('groundId') groundId: string,
    @Body() dto: CreatePricingRuleDto,
  ) {
    const parsedDates = dto.dates ? dto.dates.map(d => new Date(d)) : undefined;
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : undefined;
    const validTo = dto.validTo ? new Date(dto.validTo) : undefined;

    return this.pricingService.validatePricingRule(groundId, {
      ...dto,
      dates: parsedDates,
      validFrom,
      validTo,
    });
  }
}
