import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SyncPaymentDto {
  @ApiPropertyOptional({ description: 'Razorpay Payment ID returned by checkout SDK' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  razorpayPaymentId?: string;

  @ApiPropertyOptional({ description: 'Razorpay Signature returned by checkout SDK' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  razorpaySignature?: string;

  @ApiPropertyOptional({ description: 'Razorpay Order ID' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  razorpayOrderId?: string;

  @ApiPropertyOptional({ description: 'Generic Payment ID / Mock' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  paymentId?: string;

  @ApiPropertyOptional({ description: 'Generic Order ID / Mock' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  orderId?: string;

  @ApiPropertyOptional({ description: 'Generic Signature / Mock' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  signature?: string;

  @ApiPropertyOptional({ description: 'Short-lived HMAC checkout session token' })
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  checkoutToken?: string;
}
