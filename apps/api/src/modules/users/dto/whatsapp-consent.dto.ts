import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateWhatsAppConsentDto {
  @ApiProperty({ description: 'Consent status to receive updates on WhatsApp', example: true })
  @IsBoolean()
  granted!: boolean;

  @ApiPropertyOptional({ description: 'Source where consent was updated', example: 'SETTINGS' })
  @IsOptional()
  @IsString()
  source?: string;
}
