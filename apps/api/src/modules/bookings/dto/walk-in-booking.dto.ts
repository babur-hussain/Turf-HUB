import { IsString, IsNotEmpty, IsArray, IsEnum, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CustomerInfoDto } from './create-booking.dto';

export enum WalkInPaymentMode {
  CASH = 'CASH',
  UPI = 'UPI',
  CARD = 'CARD',
  OTHER = 'OTHER',
}

export class CreateWalkInBookingDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca', description: 'Target ground ID' })
  @IsString()
  @IsNotEmpty()
  groundId!: string;

  @ApiProperty({
    type: [String],
    example: ['60d0fe4f5311236168a109cb'],
    description: 'Array of slot IDs to book (max 6)',
  })
  @IsArray()
  @IsString({ each: true })
  slotIds!: string[];

  @ApiProperty({ type: CustomerInfoDto })
  @ValidateNested()
  @Type(() => CustomerInfoDto)
  customer!: CustomerInfoDto;

  @ApiProperty({ enum: WalkInPaymentMode, example: WalkInPaymentMode.CASH })
  @IsEnum(WalkInPaymentMode)
  paymentMode!: WalkInPaymentMode;

  @ApiPropertyOptional({ example: 'Paid full in cash at reception counter' })
  @IsOptional()
  @IsString()
  notes?: string;
}
