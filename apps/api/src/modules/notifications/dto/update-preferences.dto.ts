import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

export class ChannelPreferencesDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  PUSH?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  WHATSAPP?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  SMS?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  EMAIL?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  INBOX?: boolean;
}

export class QuietHoursDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ example: '22:00' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'start must be HH:mm format' })
  start?: string;

  @ApiPropertyOptional({ example: '07:00' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'end must be HH:mm format' })
  end?: string;

  @ApiPropertyOptional({ default: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  timezone?: string;
}

export class PushCapabilitiesDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  soundEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  vibrationEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  badgeEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  richMediaEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  bookingAlerts?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  liveMatchAlerts?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  waitlistAlerts?: boolean;

  @ApiPropertyOptional({ enum: [30, 60, 120], default: 120 })
  @IsOptional()
  @IsInt()
  @IsIn([30, 60, 120])
  reminderLeadMinutes?: number;

  @ApiPropertyOptional({
    enum: ['ALL_EVENTS', 'MILESTONES', 'FINAL_ONLY'],
    default: 'MILESTONES',
  })
  @IsOptional()
  @IsIn(['ALL_EVENTS', 'MILESTONES', 'FINAL_ONLY'])
  matchFollowGranularity?: 'ALL_EVENTS' | 'MILESTONES' | 'FINAL_ONLY';
}

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional({
    description: 'Master push notifications toggle for user account',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @ApiPropertyOptional({
    description: 'Per-category channel preferences',
    example: {
      BOOKINGS: { PUSH: true, WHATSAPP: true, EMAIL: true, SMS: true, INBOX: true },
      REMINDERS: { PUSH: true, WHATSAPP: false, SMS: false, EMAIL: false, INBOX: true },
    },
  })
  @IsOptional()
  @IsObject()
  categories?: Record<string, ChannelPreferencesDto>;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateNested()
  @Type(() => QuietHoursDto)
  quietHours?: QuietHoursDto;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateNested()
  @Type(() => PushCapabilitiesDto)
  capabilities?: PushCapabilitiesDto;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'hi'] })
  @IsOptional()
  @IsEnum(['en', 'hi'])
  language?: 'en' | 'hi';

  @ApiPropertyOptional({ description: 'WhatsApp opt-in consent toggle' })
  @IsOptional()
  @IsBoolean()
  whatsappConsent?: boolean;
}
