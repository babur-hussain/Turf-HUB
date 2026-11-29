import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Put,
  Param,
  Body,
  Query,
  Req,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { TenantRole } from '@turfhub/shared';
import { RequireTenant, TenantRoles } from '../../../common/decorators/tenant.decorator';
import { OwnerVenueService } from '../services/owner-venue.service';
import { VenuePhotoService } from '../services/venue-photo.service';
import {
  CreateVenueDto,
  UpdateVenueDto,
  ClosedDatesDto,
  PhotoUploadUrlDto,
  ConfirmPhotoDto,
  OrderPhotosDto,
} from '../dto/venue.dto';
import {
  UpdateVenueWhatsAppDto,
  WhatsAppAutomationDto,
  CreateWhatsAppTemplateDto,
} from '../dto/venue-whatsapp.dto';

@ApiTags('Owner Venues')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Tenant-Id', required: false, description: 'Tenant ID context' })
@RequireTenant()
@TenantRoles(TenantRole.OWNER, TenantRole.MANAGER)
@Controller('owner/venues')
export class OwnerVenueController {
  constructor(
    private readonly venueService: OwnerVenueService,
    private readonly photoService: VenuePhotoService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a draft venue' })
  @ApiResponse({ status: 201, description: 'Venue created in DRAFT status' })
  async createVenue(@Body() dto: CreateVenueDto, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.createVenue(dto, userId, ip, userAgent);
  }

  @Get()
  @ApiOperation({ summary: 'List all venues for the active tenant' })
  @ApiResponse({ status: 200, description: 'List of tenant venues' })
  async getVenues() {
    return this.venueService.getVenues();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a venue by ID' })
  @ApiResponse({ status: 200, description: 'Venue details' })
  async getVenueById(@Param('id') id: string) {
    return this.venueService.getVenueById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update venue details (status cannot be changed here)' })
  @ApiResponse({ status: 200, description: 'Updated venue' })
  async updateVenue(@Param('id') id: string, @Body() dto: UpdateVenueDto, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.updateVenue(id, dto, userId, ip, userAgent);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft delete a venue (fails if upcoming confirmed bookings exist)' })
  @ApiResponse({ status: 200, description: 'Venue deleted' })
  async deleteVenue(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.deleteVenue(id, userId, ip, userAgent);
  }

  @Post(':id/photos/upload-url')
  @ApiOperation({ summary: 'Request presigned upload URL for a venue photo' })
  @ApiResponse({ status: 201, description: 'Presigned upload URL' })
  async getPhotoUploadUrl(@Param('id') id: string, @Body() dto: PhotoUploadUrlDto) {
    return this.photoService.createPhotoUploadUrl(id, dto);
  }

  @Post(':id/photos')
  @ApiOperation({ summary: 'Confirm uploaded venue photo' })
  @ApiResponse({ status: 201, description: 'Photo confirmed and attached to venue' })
  async confirmPhoto(@Param('id') id: string, @Body() dto: ConfirmPhotoDto) {
    return this.photoService.confirmPhotoUpload(id, dto);
  }

  @Patch(':id/photos/order')
  @ApiOperation({ summary: 'Reorder venue photos and select cover image' })
  @ApiResponse({ status: 200, description: 'Photos reordered' })
  async orderPhotos(@Param('id') id: string, @Body() dto: OrderPhotosDto) {
    return this.photoService.orderPhotos(id, dto);
  }

  @Delete(':id/photos')
  @ApiOperation({ summary: 'Delete a venue photo' })
  @ApiResponse({ status: 200, description: 'Photo deleted from venue and storage' })
  async deletePhoto(@Param('id') id: string, @Query('photoUrl') photoUrl: string) {
    return this.photoService.deletePhoto(id, photoUrl);
  }

  @Post(':id/submit-for-review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit venue for admin review (validates all go-live preconditions)' })
  @ApiResponse({ status: 200, description: 'Venue moved to PENDING_REVIEW' })
  async submitForReview(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.submitForReview(id, userId, ip, userAgent);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a live venue' })
  @ApiResponse({ status: 200, description: 'Venue paused' })
  async pauseVenue(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.pauseVenue(id, userId, ip, userAgent);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resume a paused venue (re-evaluates go-live preconditions)' })
  @ApiResponse({ status: 200, description: 'Venue resumed to LIVE' })
  async resumeVenue(@Param('id') id: string, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.resumeVenue(id, userId, ip, userAgent);
  }

  @Put(':id/closed-dates')
  @ApiOperation({ summary: 'Set venue closed dates' })
  @ApiResponse({ status: 200, description: 'Closed dates updated' })
  async setClosedDates(@Param('id') id: string, @Body() dto: ClosedDatesDto, @Req() req: any) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.setClosedDates(id, dto.dates, dto.reason || '', userId, ip, userAgent);
  }

  @Get(':id/whatsapp')
  @ApiOperation({ summary: 'Get WhatsApp & LoomiFlow settings for this venue' })
  @ApiResponse({ status: 200, description: 'Venue WhatsApp settings and webhook URL' })
  async getWhatsAppSettings(@Param('id') id: string) {
    return this.venueService.getVenueWhatsAppSettings(id);
  }

  @Put(':id/whatsapp')
  @ApiOperation({ summary: 'Update WhatsApp & LoomiFlow configuration for this venue' })
  @ApiResponse({ status: 200, description: 'Updated WhatsApp configuration' })
  async updateWhatsAppSettings(
    @Param('id') id: string,
    @Body() dto: UpdateVenueWhatsAppDto,
    @Req() req: any,
  ) {
    const userId = req.user.userId;
    const ip = req.ip;
    const userAgent = req.headers['user-agent'];
    return this.venueService.updateVenueWhatsAppSettings(id, dto, userId, ip, userAgent);
  }

  @Post(':id/whatsapp/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test LoomiFlow WhatsApp connectivity for this venue' })
  @ApiResponse({ status: 200, description: 'LoomiFlow connection health status' })
  async testWhatsAppConnection(@Param('id') id: string, @Body() dto?: UpdateVenueWhatsAppDto) {
    return this.venueService.testVenueWhatsAppConnection(id, dto);
  }

  @Get(':id/whatsapp/templates')
  @ApiOperation({ summary: 'Get all approved, pre-approved, and synced WhatsApp templates for this venue' })
  @ApiResponse({ status: 200, description: 'List of templates' })
  async getWhatsAppTemplates(@Param('id') id: string) {
    return this.venueService.getVenueWhatsAppTemplates(id);
  }

  @Post(':id/whatsapp/templates/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sync templates from Meta and LoomiFlow' })
  @ApiResponse({ status: 200, description: 'Sync result' })
  async syncWhatsAppTemplates(@Param('id') id: string) {
    return this.venueService.syncVenueWhatsAppTemplates(id);
  }

  @Post(':id/whatsapp/templates/sync-defaults')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sync all 6 predefined WhatsApp templates with LoomiFlow & Meta' })
  @ApiResponse({ status: 200, description: 'Default templates sync status' })
  async syncDefaultTemplates(@Param('id') id: string) {
    return this.venueService.syncVenueDefaultTemplates(id);
  }

  @Post(':id/whatsapp/templates')
  @ApiOperation({ summary: 'Submit a new WhatsApp message template to Meta for approval' })
  @ApiResponse({ status: 201, description: 'Template submission status' })
  async createWhatsAppTemplate(
    @Param('id') id: string,
    @Body() dto: CreateWhatsAppTemplateDto,
  ) {
    return this.venueService.createVenueWhatsAppTemplate(id, dto);
  }

  @Get(':id/whatsapp/automation')
  @ApiOperation({ summary: 'Get WhatsApp automation timing and instant confirmation rules' })
  @ApiResponse({ status: 200, description: 'Automation rules' })
  async getWhatsAppAutomation(@Param('id') id: string) {
    return this.venueService.getVenueWhatsAppAutomation(id);
  }

  @Put(':id/whatsapp/automation')
  @ApiOperation({ summary: 'Update WhatsApp automation timing and instant confirmation rules' })
  @ApiResponse({ status: 200, description: 'Updated automation rules' })
  async updateWhatsAppAutomation(
    @Param('id') id: string,
    @Body() dto: WhatsAppAutomationDto,
  ) {
    return this.venueService.updateVenueWhatsAppAutomation(id, dto);
  }
}
