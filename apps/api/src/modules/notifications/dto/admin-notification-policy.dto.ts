import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { UpdateNotificationPreferencesDto } from './update-preferences.dto';

export class UpdateAdminNotificationPolicyDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  pushEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  whatsappEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  smsEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  inboxEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  respectUserPreferencesInBroadcasts?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  allowQuietHoursBypassForCritical?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enforceOptInForPromotions?: boolean;

  @ApiPropertyOptional({ default: 120, minimum: 15, maximum: 360 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(360)
  defaultReminderLeadMinutes?: number;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxPushPerUserPerHour?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  defaultSoundEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  defaultBadgeEnabled?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  defaultRichMediaEnabled?: boolean;
}

export class QueryAdminUserPreferencesDto {
  @ApiPropertyOptional({ description: 'Search by user name, phone, email, or city' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @ApiPropertyOptional({
    enum: ['all', 'push_ready', 'quiet_hours', 'wa_opted_in', 'push_muted'],
    default: 'all',
  })
  @IsOptional()
  @IsIn(['all', 'push_ready', 'quiet_hours', 'wa_opted_in', 'push_muted'])
  filter?: 'all' | 'push_ready' | 'quiet_hours' | 'wa_opted_in' | 'push_muted';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class AdminUpdateUserPreferencesDto extends UpdateNotificationPreferencesDto {
  @ApiPropertyOptional({ description: 'Admin audit reason for override' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
