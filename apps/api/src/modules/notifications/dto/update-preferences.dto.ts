import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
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

export class UpdateNotificationPreferencesDto {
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

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'hi'] })
  @IsOptional()
  @IsEnum(['en', 'hi'])
  language?: 'en' | 'hi';

  @ApiPropertyOptional({ description: 'WhatsApp opt-in consent toggle' })
  @IsOptional()
  @IsBoolean()
  whatsappConsent?: boolean;
}
