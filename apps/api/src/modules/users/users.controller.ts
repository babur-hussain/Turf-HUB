import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Patch,
  Post,
  Headers,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { FcmTokenDto } from './dto/fcm-token.dto';
import { UpdateWhatsAppConsentDto } from './dto/whatsapp-consent.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('users')
@ApiBearerAuth('firebase-auth')
@Controller('me')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({ status: 200, description: 'User profile retrieved' })
  async getProfile(@CurrentUser('userId') userId: string) {
    return this.usersService.getProfile(userId);
  }

  @Patch()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary: 'Update user profile',
    description: 'Update whitelist profile fields (name, avatar, sports, city)',
  })
  @ApiResponse({ status: 200, description: 'Profile updated' })
  async updateProfile(@CurrentUser('userId') userId: string, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Post('fcm-token')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Register FCM device push token' })
  @ApiResponse({ status: 200, description: 'Token registered' })
  async addFcmToken(@CurrentUser('userId') userId: string, @Body() dto: FcmTokenDto) {
    return this.usersService.addFcmToken(userId, dto);
  }

  @Delete('fcm-token')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Unregister FCM device push token' })
  @ApiResponse({ status: 200, description: 'Token removed' })
  async removeFcmToken(@CurrentUser('userId') userId: string, @Body() dto: FcmTokenDto) {
    return this.usersService.removeFcmToken(userId, dto.token);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3600000 } })
  @ApiOperation({
    summary: 'Request DPDP account deletion',
    description:
      'Soft-deletes user account, revokes sessions, and schedules anonymization. Fails if user owns active turfs or has upcoming bookings.',
  })
  @ApiResponse({ status: 200, description: 'Account scheduled for deletion' })
  async deleteAccount(
    @CurrentUser('userId') userId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.usersService.deleteAccount(userId, ip, userAgent);
  }

  @Post('export-data')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 3600000 } })
  @ApiOperation({ summary: 'Export user data for DPDP data portability' })
  @ApiResponse({ status: 200, description: 'User data exported' })
  async exportData(@CurrentUser('userId') userId: string) {
    return this.usersService.exportData(userId);
  }

  @Post('revoke-sessions')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Revoke all active sessions' })
  @ApiResponse({ status: 200, description: 'Sessions revoked' })
  async revokeSessions(@CurrentUser('userId') userId: string) {
    return this.usersService.revokeSessions(userId);
  }

  @Patch('whatsapp-consent')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Update WhatsApp notification consent preference' })
  @ApiResponse({ status: 200, description: 'WhatsApp consent preference updated' })
  async updateWhatsAppConsent(
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateWhatsAppConsentDto,
    @Ip() ip: string,
  ) {
    return this.usersService.updateWhatsAppConsent(userId, dto, ip);
  }

  @Get('favorites')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Get authenticated player favorite venues' })
  @ApiResponse({ status: 200, description: 'Favorite venues list' })
  async getFavoriteVenues(@CurrentUser('userId') userId: string) {
    return this.usersService.getFavoriteVenues(userId);
  }

  @Post('favorites/:venueId')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Save a venue to player favorites' })
  @ApiResponse({ status: 200, description: 'Venue saved to favorites' })
  async addFavoriteVenue(@CurrentUser('userId') userId: string, @Param('venueId') venueId: string) {
    return this.usersService.addFavoriteVenue(userId, venueId);
  }

  @Delete('favorites/:venueId')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Remove a venue from player favorites' })
  @ApiResponse({ status: 200, description: 'Venue removed from favorites' })
  async removeFavoriteVenue(
    @CurrentUser('userId') userId: string,
    @Param('venueId') venueId: string,
  ) {
    return this.usersService.removeFavoriteVenue(userId, venueId);
  }
}
