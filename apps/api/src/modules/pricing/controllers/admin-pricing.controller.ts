import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { UserRole, VenueStatus } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AdminPricingService } from '../services/admin-pricing.service';
import {
  AdminCreateManualOverrideDto,
  AdminCreateRulePayloadDto,
  AdminPricingPolicyPatchDto,
  PricingPreviewQueryDto,
  UpdatePricingRuleDto,
} from '../dto/pricing.dto';
import { UpdateGroundDto } from '../../venues/dto/ground.dto';

@ApiTags('Admin Pricing')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/pricing')
export class AdminPricingController {
  constructor(private readonly adminPricingService: AdminPricingService) {}

  @Get('policy')
  @ApiOperation({ summary: 'Get global dynamic pricing guardrails policy' })
  @ApiResponse({ status: 200, description: 'Global pricing guardrails policy' })
  async getPolicy() {
    return this.adminPricingService.getPolicy();
  }

  @Patch('policy')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update global dynamic pricing guardrails policy' })
  @ApiResponse({ status: 200, description: 'Updated pricing guardrails policy' })
  async updatePolicy(
    @Body() dto: AdminPricingPolicyPatchDto,
    @Query('reason') reason: string,
    @Req() req: any,
  ) {
    return this.adminPricingService.updatePolicy(
      dto,
      reason || 'Admin updated dynamic pricing guardrails policy',
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Get('venues')
  @ApiOperation({ summary: 'List venues & grounds with pricing rule counts and session durations' })
  @ApiResponse({ status: 200, description: 'Venues and grounds pricing summary' })
  async listVenues(
    @Query('search') search?: string,
    @Query('status') status?: VenueStatus,
    @Query('city') city?: string,
  ) {
    return this.adminPricingService.listVenuesWithGrounds({ search, status, city });
  }

  @Get('grounds/:groundId')
  @ApiOperation({
    summary: 'Get ground workspace including rules, overrides, durations, and policy',
  })
  @ApiResponse({ status: 200, description: 'Ground pricing workspace' })
  async getGroundWorkspace(@Param('groundId') groundId: string) {
    return this.adminPricingService.getGroundPricingWorkspace(groundId);
  }

  @Post('rules')
  @ApiOperation({ summary: 'Create smart dynamic or base pricing rule across one or more grounds' })
  @ApiResponse({ status: 201, description: 'Pricing rules created' })
  async createRules(@Body() dto: AdminCreateRulePayloadDto, @Req() req: any) {
    return this.adminPricingService.createRulesForGrounds(
      dto,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Post('overrides')
  @ApiOperation({
    summary: 'Create permanent or temporary (1d/2d/7d/9d/custom) manual slot override(s)',
  })
  @ApiResponse({ status: 201, description: 'Manual slot overrides created' })
  async createManualOverrides(@Body() dto: AdminCreateManualOverrideDto, @Req() req: any) {
    return this.adminPricingService.createManualOverridesForGrounds(
      dto,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Patch('rules/:ruleId')
  @ApiOperation({ summary: 'Update any pricing rule or manual override' })
  @ApiResponse({ status: 200, description: 'Pricing rule updated' })
  async updateRule(
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdatePricingRuleDto,
    @Req() req: any,
  ) {
    return this.adminPricingService.updateRule(
      ruleId,
      dto,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Delete('rules/:ruleId')
  @ApiOperation({ summary: 'Delete a pricing rule or manual override' })
  @ApiResponse({ status: 200, description: 'Pricing rule deleted' })
  async deleteRule(@Param('ruleId') ruleId: string, @Req() req: any) {
    return this.adminPricingService.deleteRule(
      ruleId,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Patch('grounds/:groundId/durations')
  @ApiOperation({
    summary: 'Configure ground base slot size, custom session durations, and multi-hour packages',
  })
  @ApiResponse({ status: 200, description: 'Ground durations updated' })
  async updateGroundDurations(
    @Param('groundId') groundId: string,
    @Body() dto: UpdateGroundDto,
    @Req() req: any,
  ) {
    return this.adminPricingService.updateGroundDurations(
      groundId,
      dto,
      req.user.userId,
      req.ip,
      req.headers['user-agent'],
    );
  }

  @Get('grounds/:groundId/preview')
  @ApiOperation({ summary: 'Simulate resolved prices with occupancy & custom session durations' })
  @ApiResponse({ status: 200, description: 'Simulated pricing grid' })
  async simulatePreview(
    @Param('groundId') groundId: string,
    @Query() query: PricingPreviewQueryDto,
  ) {
    const simulatedOccupancyPct =
      query.simulatedOccupancyPct !== undefined ? Number(query.simulatedOccupancyPct) : undefined;
    const sessionDurationMinutes =
      query.sessionDurationMinutes !== undefined ? Number(query.sessionDurationMinutes) : undefined;

    return this.adminPricingService.simulatePricingPreview(groundId, query.from, query.to, {
      simulatedOccupancyPct: Number.isFinite(simulatedOccupancyPct)
        ? simulatedOccupancyPct
        : undefined,
      sessionDurationMinutes: Number.isFinite(sessionDurationMinutes)
        ? sessionDurationMinutes
        : undefined,
    });
  }
}
