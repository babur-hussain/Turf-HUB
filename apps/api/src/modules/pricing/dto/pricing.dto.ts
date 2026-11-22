import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsEnum,
  IsNumber,
  Min,
  Matches,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DayType } from '@turfhub/shared';

export class CreatePricingRuleDto {
  @ApiProperty({ example: 'Prime Evening Peak' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: DayType, example: DayType.ALL })
  @IsEnum(DayType)
  dayType!: DayType;

  @ApiPropertyOptional({ type: [String], example: ['2026-12-31'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  dates?: string[];

  @ApiProperty({ example: '18:00', description: 'Start time in HH:mm format' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  startTime!: string;

  @ApiProperty({ example: '02:00', description: 'End time in HH:mm format (overnight supported)' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be in HH:mm format' })
  endTime!: string;

  @ApiProperty({ example: 150000, description: 'Price in paise (e.g. 150000 = ₹1,500)' })
  @IsNumber()
  @Min(1)
  pricePaise!: number;

  @ApiPropertyOptional({ example: 1, default: 0 })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsString()
  @IsOptional()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsString()
  @IsOptional()
  validTo?: string;

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class UpdatePricingRuleDto {
  @ApiPropertyOptional({ example: 'Prime Evening Peak' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ enum: DayType })
  @IsEnum(DayType)
  @IsOptional()
  dayType?: DayType;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  dates?: string[];

  @ApiPropertyOptional({ example: '18:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'startTime must be in HH:mm format' })
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: '02:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):([0-5]\d)$/, { message: 'endTime must be in HH:mm format' })
  @IsOptional()
  endTime?: string;

  @ApiPropertyOptional({ example: 180000 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  pricePaise?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiPropertyOptional({ example: '2026-01-01T00:00:00.000Z' })
  @IsString()
  @IsOptional()
  validFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59.000Z' })
  @IsString()
  @IsOptional()
  validTo?: string;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class PricingPreviewQueryDto {
  @ApiProperty({ example: '2026-12-01' })
  @IsString()
  @IsNotEmpty()
  from!: string;

  @ApiProperty({ example: '2026-12-03' })
  @IsString()
  @IsNotEmpty()
  to!: string;
}
