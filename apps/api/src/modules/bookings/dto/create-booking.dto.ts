import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber,
  IsInt,
  IsBoolean,
  Min,
  Max,
  MaxLength,
  ArrayMaxSize,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CustomerInfoDto {
  @ApiProperty({ example: 'Rahul Sharma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;

  @ApiPropertyOptional({ example: 'rahul@example.com' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;
}

export class AddOnItemDto {
  @ApiProperty({ example: 'ball' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  id!: string;

  @ApiPropertyOptional({ example: 'Match Football (FIFA Pro)' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    example: 10000,
    description: 'Ignored server-side; authoritative catalog price used',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  pricePaise?: number;

  @ApiProperty({ example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class PlayerItemDto {
  @ApiProperty({ example: 'Rohit Sharma' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: '+919876543211' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ example: 'Striker' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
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

  @ApiPropertyOptional({
    example: 200000,
    description: 'Expected total in integer paise for price-race detection',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedTotalPaise?: number;

  @ApiPropertyOptional({ example: 'SAVE20', description: 'Coupon code' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  couponCode?: string;

  @ApiPropertyOptional({ example: true, description: 'WhatsApp booking updates consent' })
  @IsOptional()
  whatsAppConsent?: boolean;

  @ApiPropertyOptional({ type: [AddOnItemDto], description: 'Selected add-on amenities' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AddOnItemDto)
  addOns?: AddOnItemDto[];

  @ApiPropertyOptional({ type: [PlayerItemDto], description: 'Squad roster or player list' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PlayerItemDto)
  players?: PlayerItemDto[];

  @ApiPropertyOptional({ example: 'Mumbai Warriors FC' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  teamName?: string;

  @ApiPropertyOptional({ example: 'Need extra stumps & ball' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  splitBill?: boolean;
}
