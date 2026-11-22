import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class LogoutDto {
  @ApiPropertyOptional({ description: 'Specific FCM push token to unregister' })
  @IsOptional()
  @IsString()
  fcmToken?: string;

  @ApiPropertyOptional({
    description: 'If true, revokes all Firebase refresh tokens across all devices',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  allDevices?: boolean;
}
