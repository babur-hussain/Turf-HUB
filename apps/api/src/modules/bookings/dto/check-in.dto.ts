import { IsNotEmpty, IsOptional, IsString, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CheckInDto {
  @ApiPropertyOptional({
    example: '{"bookingId":"...","sig":"..."}',
    description: 'Signed HMAC QR check-in string or raw token (required if bookingCode omitted)',
  })
  @ValidateIf(o => !o.bookingCode || String(o.bookingCode).trim().length === 0)
  @IsString()
  @IsNotEmpty({ message: 'Either qrToken or bookingCode must be provided for check-in.' })
  qrToken?: string;

  @ApiPropertyOptional({
    example: 'TH-92K4MP',
    description: 'Human-readable booking code for manual check-in (required if qrToken omitted)',
  })
  @ValidateIf(o => !o.qrToken || String(o.qrToken).trim().length === 0)
  @IsString()
  @IsNotEmpty({ message: 'Either qrToken or bookingCode must be provided for check-in.' })
  bookingCode?: string;
}

export class NoShowDto {
  @ApiPropertyOptional({ example: 'Customer did not show up within 15 minutes of start time' })
  @IsOptional()
  @IsString()
  reason?: string;
}
