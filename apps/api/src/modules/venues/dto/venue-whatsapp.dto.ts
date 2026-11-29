import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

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
    description: 'Custom LoomiFlow API URL if self-hosted (default: LOOMIFLOW_API_URL)',
  })
  @IsOptional()
  @IsString()
  apiUrl?: string;
}
