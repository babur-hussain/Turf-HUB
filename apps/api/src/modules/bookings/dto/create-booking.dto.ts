import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsNumber,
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
}
