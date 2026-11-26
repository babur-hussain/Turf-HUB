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

  @ApiPropertyOptional({ description: 'Razorpay Order ID' })
  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @ApiPropertyOptional({ description: 'Generic Payment ID / Mock' })
  @IsOptional()
  @IsString()
  paymentId?: string;

  @ApiPropertyOptional({ description: 'Generic Order ID / Mock' })
  @IsOptional()
  @IsString()
  orderId?: string;

  @ApiPropertyOptional({ description: 'Generic Signature / Mock' })
  @IsOptional()
  @IsString()
  signature?: string;
}
