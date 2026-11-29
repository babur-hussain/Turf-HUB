import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';

export class WhatsAppAutomationDto {
  @ApiPropertyOptional({ description: 'Send instant WhatsApp confirmation to the host/booker' })
  @IsOptional()
  @IsBoolean()
  notifyHostOnBooking?: boolean;

  @ApiPropertyOptional({ description: 'Template name for host booking confirmation' })
  @IsOptional()
  @IsString()
  hostTemplateName?: string;

  @ApiPropertyOptional({ description: 'Include web match pass QR link in message' })
  @IsOptional()
  @IsBoolean()
  includeQrPassLink?: boolean;

  @ApiPropertyOptional({ description: 'Include Google Maps directions link in message' })
  @IsOptional()
  @IsBoolean()
  includeDirectionsLink?: boolean;

  @ApiPropertyOptional({ description: 'Send instant alert to turf admin/manager on new booking' })
  @IsOptional()
  @IsBoolean()
  notifyAdminOnBooking?: boolean;

  @ApiPropertyOptional({
    description: 'WhatsApp numbers for admin alerts (e.g. +919203580338)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  adminNotificationPhones?: string[];

  @ApiPropertyOptional({ description: 'Template name for admin alert' })
  @IsOptional()
  @IsString()
  adminTemplateName?: string;

  @ApiPropertyOptional({ description: 'Send match pass invite to team players' })
  @IsOptional()
  @IsBoolean()
  notifyPlayersOnBooking?: boolean;

  @ApiPropertyOptional({ description: 'Template name for player match pass' })
  @IsOptional()
  @IsString()
  playerTemplateName?: string;

  @ApiPropertyOptional({ description: 'Enable automated pre-match reminders' })
  @IsOptional()
  @IsBoolean()
  sendPreMatchReminder?: boolean;

  @ApiPropertyOptional({
    description: 'Minutes before match to send reminder (30, 60, 120, 240)',
    default: 120,
  })
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1440)
  preMatchReminderMinutes?: number;

  @ApiPropertyOptional({ description: 'Template name for pre-match reminder' })
  @IsOptional()
  @IsString()
  reminderTemplateName?: string;

  @ApiPropertyOptional({ description: 'Send review request 30 mins after match' })
  @IsOptional()
  @IsBoolean()
  sendPostMatchReview?: boolean;

  @ApiPropertyOptional({ description: 'Template name for post-match review' })
  @IsOptional()
  @IsString()
  reviewTemplateName?: string;

  @ApiPropertyOptional({ description: 'Send cancellation & refund notification' })
  @IsOptional()
  @IsBoolean()
  notifyOnCancellation?: boolean;

  @ApiPropertyOptional({ description: 'Template name for cancellation' })
  @IsOptional()
  @IsString()
  cancellationTemplateName?: string;
}

export class CreateWhatsAppTemplateDto {
  @ApiProperty({
    description: 'Lowercase alphanumeric template name with underscores',
    example: 'turfhub_booking_pass_v1',
  })
  @IsNotEmpty()
  @IsString()
  @Matches(/^[a-z0-9_]+$/, {
    message: 'Template name must contain only lowercase letters, numbers, and underscores',
  })
  name!: string;

  @ApiProperty({ description: 'Category required by Meta', enum: ['UTILITY', 'MARKETING'] })
  @IsNotEmpty()
  @IsEnum(['UTILITY', 'MARKETING'])
  category!: 'UTILITY' | 'MARKETING';

  @ApiProperty({ description: 'Language code (e.g. en, en_US, hi)', example: 'en' })
  @IsNotEmpty()
  @IsString()
  language!: string;

  @ApiProperty({ description: 'Template components (HEADER, BODY, FOOTER, BUTTONS)' })
  @IsNotEmpty()
  @IsArray()
  components!: any[];

  @ApiPropertyOptional({ description: 'Friendly description for turf operators' })
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateVenueWhatsAppDto {
  @ApiPropertyOptional({ description: 'Enable WhatsApp messaging for this venue via LoomiFlow' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ description: 'LoomiFlow API Key for this venue/factory' })
  @IsOptional()
  @IsString()
  apiKey?: string;

  @ApiPropertyOptional({ description: 'LoomiFlow API Secret for signing outgoing requests' })
  @IsOptional()
  @IsString()
  apiSecret?: string;

  @ApiPropertyOptional({
    description: 'Webhook secret configured in LoomiFlow to verify HMAC incoming webhooks',
  })
  @IsOptional()
  @IsString()
  webhookSecret?: string;

  @ApiPropertyOptional({
    description: 'WhatsApp business number connected in LoomiFlow (e.g. +919876543210)',
  })
  @IsOptional()
  @IsString()
  whatsappNumber?: string;

  @ApiPropertyOptional({
    description: 'Custom LoomiFlow API URL if self-hosted (default: https://whatsappapi.lfvs.in)',
  })
  @IsOptional()
  @IsString()
  apiUrl?: string;

  @ApiPropertyOptional({ description: 'WhatsApp messaging automation & timing settings' })
  @IsOptional()
  @ValidateNested()
  @Type(() => WhatsAppAutomationDto)
  automation?: WhatsAppAutomationDto;
}
