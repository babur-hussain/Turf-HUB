import { IsNumber, IsOptional, IsString, IsNotEmpty, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PlayerCancelBookingDto {
  @ApiProperty({
    example: 100000,
    description: 'Expected refund in integer paise (from /refund-preview)',
  })
  @IsNumber()
  @Min(0)
  expectedRefundPaise!: number;

  @ApiPropertyOptional({ example: 'Change of plans' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class OwnerCancelBookingDto {
  @ApiProperty({
    example: 'Court floodlights damaged due to storm',
    description: 'Cancellation reason is mandatory for owner cancellations',
  })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
