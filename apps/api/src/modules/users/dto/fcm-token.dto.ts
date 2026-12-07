import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class FcmTokenDto {
  @ApiProperty({
    description: 'Firebase Cloud Messaging device push registration token',
    example: 'f72k3...xyz',
  })
  @IsNotEmpty()
  @IsString()
  token!: string;

  @ApiPropertyOptional({ enum: ['ios', 'android'] })
  @IsOptional()
  @IsEnum(['ios', 'android'])
  platform?: 'ios' | 'android';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  appVersion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  appId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  locale?: string;

  @ApiPropertyOptional({ enum: ['granted', 'denied', 'provisional', 'undetermined'] })
  @IsOptional()
  @IsEnum(['granted', 'denied', 'provisional', 'undetermined'])
  permissionStatus?: 'granted' | 'denied' | 'provisional' | 'undetermined';

  @ApiPropertyOptional({ example: 'Pixel 8 / iPhone 15 Pro' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  deviceModel?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  supportsRichPush?: boolean;
}
