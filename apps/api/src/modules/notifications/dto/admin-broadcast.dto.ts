import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';

export const ADMIN_BROADCAST_TARGETS = [
  'ALL_PLAYERS',
  'CITY',
  'PUSH_ENABLED',
  'SPECIFIC_USERS',
] as const;

export const ANDROID_PUSH_CHANNELS = [
  'promotions',
  'bookings_channel',
  'reminders',
  'system',
] as const;

export class SendAdminBroadcastDto {
  @ApiProperty({ example: 'Weekend Cricket Bonanza!' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  title!: string;

  @ApiProperty({ example: 'Book any night turf slot tonight and enjoy instant pass confirmation.' })
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  body!: string;

  @ApiProperty({ enum: ADMIN_BROADCAST_TARGETS, example: 'PUSH_ENABLED' })
  @IsEnum(ADMIN_BROADCAST_TARGETS)
  targetType!: (typeof ADMIN_BROADCAST_TARGETS)[number];

  @ApiPropertyOptional({ example: 'Betul' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({ type: [String], example: ['507f1f77bcf86cd799439011'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  userIds?: string[];

  @ApiPropertyOptional({
    enum: [NotificationChannel.PUSH, NotificationChannel.INBOX],
    isArray: true,
    default: [NotificationChannel.PUSH, NotificationChannel.INBOX],
  })
  @IsOptional()
  @IsArray()
  @IsEnum([NotificationChannel.PUSH, NotificationChannel.INBOX], { each: true })
  channels?: NotificationChannel[];

  @ApiPropertyOptional({ enum: NotificationCategory, default: NotificationCategory.PROMOTIONS })
  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;

  @ApiPropertyOptional({ enum: NotificationPriority, default: NotificationPriority.NORMAL })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @ApiPropertyOptional({ example: 'turfhub://search' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  deepLink?: string;

  @ApiPropertyOptional({ enum: ANDROID_PUSH_CHANNELS, default: 'promotions' })
  @IsOptional()
  @IsEnum(ANDROID_PUSH_CHANNELS)
  androidChannelId?: (typeof ANDROID_PUSH_CHANNELS)[number];

  @ApiPropertyOptional({ example: 'CRICKET' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sport?: string;

  @ApiPropertyOptional({
    description: 'Dynamically honor user notification preferences & quiet hours',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  respectUserPreferences?: boolean;
}

export class PreviewAdminBroadcastQueryDto {
  @ApiProperty({ enum: ADMIN_BROADCAST_TARGETS, example: 'ALL_PLAYERS' })
  @IsEnum(ADMIN_BROADCAST_TARGETS)
  targetType!: (typeof ADMIN_BROADCAST_TARGETS)[number];

  @ApiPropertyOptional({ example: 'Betul' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @ApiPropertyOptional({ example: '507f1f77bcf86cd799439011,507f1f77bcf86cd799439012' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  userIds?: string;

  @ApiPropertyOptional({ example: 'CRICKET' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sport?: string;

  @ApiPropertyOptional({ enum: NotificationCategory, default: NotificationCategory.PROMOTIONS })
  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;

  @ApiPropertyOptional({ enum: NotificationPriority, default: NotificationPriority.NORMAL })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  respectUserPreferences?: boolean;
}
