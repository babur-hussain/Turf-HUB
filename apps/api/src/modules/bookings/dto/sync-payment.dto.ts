import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class SyncPaymentDto {
  @ApiPropertyOptional({ description: 'Razorpay Payment ID returned by checkout SDK' })
  @IsOptional()
  @IsString()
  razorpayPaymentId?: string;

  @ApiPropertyOptional({ description: 'Razorpay Signature returned by checkout SDK' })
  @IsOptional()
  @IsString()
  razorpaySignature?: string;
}
