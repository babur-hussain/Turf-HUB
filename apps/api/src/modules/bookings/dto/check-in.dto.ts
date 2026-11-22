import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CheckInDto {
  @ApiPropertyOptional({
    example: '{"bookingId":"...","sig":"..."}',
    description: 'Signed HMAC QR check-in string or raw token',
  })
  @IsOptional()
  @IsString()
  qrToken?: string;

  @ApiPropertyOptional({
    example: 'TH-92K4MP',
    description: 'Human-readable booking code for manual check-in',
  })
  @IsOptional()
  @IsString()
  bookingCode?: string;
}

export class NoShowDto {
  @ApiPropertyOptional({ example: 'Customer did not show up within 15 minutes of start time' })
  @IsOptional()
  @IsString()
  reason?: string;
}
