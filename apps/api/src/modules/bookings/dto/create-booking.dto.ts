import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber,
  IsBoolean,
  Min,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CustomerInfoDto {
  @ApiProperty({ example: 'Rahul Sharma' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @ApiPropertyOptional({ example: 'rahul@example.com' })
  @IsOptional()
  @IsString()
  email?: string;
}

export class AddOnItemDto {
  @ApiProperty({ example: 'addon_ball' })
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ example: 'Match Football (FIFA Pro)' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 10000, description: 'Price in integer paise' })
  @IsNumber()
  @Min(0)
  pricePaise!: number;

  @ApiProperty({ example: 1, default: 1 })
  @IsNumber()
  @Min(1)
  quantity!: number;
}

export class PlayerItemDto {
  @ApiProperty({ example: 'Rohit Sharma' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: '+919876543211' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'Striker' })
  @IsOptional()
  @IsString()
  role?: string;
}

export class CreateBookingDto {
  @ApiProperty({ example: '60d0fe4f5311236168a109ca', description: 'Target ground ID' })
  @IsString()
  @IsNotEmpty()
  groundId!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['60d0fe4f5311236168a109cb'],
    description: 'Direct array of slot IDs (max 6)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  slotIds?: string[];

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Venue-local date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;

  @ApiPropertyOptional({ example: '18:00', description: 'Start time (HH:mm)' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'startTime must be in HH:mm format' })
  startTime?: string;

  @ApiPropertyOptional({ example: 60, description: 'Duration in minutes' })
  @IsOptional()
  @IsNumber()
  @Min(30)
  durationMinutes?: number;

  @ApiPropertyOptional({ type: CustomerInfoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CustomerInfoDto)
  customer?: CustomerInfoDto;

  @ApiPropertyOptional({ example: 200000, description: 'Expected total in integer paise for price-race detection' })
  @IsOptional()
  @IsNumber()
  expectedTotalPaise?: number;

  @ApiPropertyOptional({ example: 'SAVE20', description: 'Coupon code' })
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ example: true, description: 'WhatsApp booking updates consent' })
  @IsOptional()
  whatsAppConsent?: boolean;

  @ApiPropertyOptional({ type: [AddOnItemDto], description: 'Selected add-on amenities' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AddOnItemDto)
  addOns?: AddOnItemDto[];

  @ApiPropertyOptional({ type: [PlayerItemDto], description: 'Squad roster or player list' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlayerItemDto)
  players?: PlayerItemDto[];

  @ApiPropertyOptional({ example: 'Mumbai Warriors FC' })
  @IsOptional()
  @IsString()
  teamName?: string;

  @ApiPropertyOptional({ example: 'Need extra stumps & ball' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  splitBill?: boolean;
}
