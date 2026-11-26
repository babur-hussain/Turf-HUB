import { IsString, IsOptional, IsNumber, IsEnum, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { SportType, VenueStatus } from '@turfhub/shared';

export class PublicVenueQueryDto {
  @ApiPropertyOptional({ enum: VenueStatus, example: VenueStatus.LIVE })
  @IsEnum(VenueStatus)
  @IsOptional()
  status?: VenueStatus;

  @ApiPropertyOptional({ example: 'Bhopal' })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiPropertyOptional({ enum: SportType, example: SportType.FOOTBALL })
  @IsEnum(SportType)
  @IsOptional()
  sport?: SportType;

  @ApiPropertyOptional({ example: 'PARKING' })
  @IsString()
  @IsOptional()
  amenities?: string;

  @ApiPropertyOptional({ example: 50000, description: 'Minimum price in paise' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  minPrice?: number;

  @ApiPropertyOptional({ example: 300000, description: 'Maximum price in paise' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  maxPrice?: number;

  @ApiPropertyOptional({ example: 4.0, description: 'Minimum average rating (0-5)' })
  @IsNumber()
  @Min(0)
  @Max(5)
  @IsOptional()
  @Type(() => Number)
  minRating?: number;

  @ApiPropertyOptional({ example: 'cricket arena' })
  @IsString()
  @IsOptional()
  q?: string;

  @ApiPropertyOptional({ example: 'cricket arena', description: 'Alias for q' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ example: 23.2599, description: 'Latitude' })
  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  lat?: number;

  @ApiPropertyOptional({ example: 77.4126, description: 'Longitude' })
  @IsNumber()
  @IsOptional()
  @Type(() => Number)
  lng?: number;

  @ApiPropertyOptional({ example: 25, default: 25, description: 'Search radius in kilometers' })
  @IsNumber()
  @Min(1)
  @Max(200)
  @IsOptional()
  @Type(() => Number)
  radiusKm?: number;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'Search date YYYY-MM-DD' })
  @IsString()
  @IsOptional()
  date?: string;

  @ApiPropertyOptional({ example: '18:00', description: 'Start time HH:mm' })
  @IsString()
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: 60, description: 'Required contiguous duration in minutes' })
  @IsNumber()
  @Min(30)
  @IsOptional()
  @Type(() => Number)
  durationMinutes?: number;

  @ApiPropertyOptional({ enum: ['exact', 'window'], default: 'exact' })
  @IsString()
  @IsOptional()
  mode?: 'exact' | 'window';

  @ApiPropertyOptional({ example: '06:00', description: 'Window start time HH:mm' })
  @IsString()
  @IsOptional()
  windowFrom?: string;

  @ApiPropertyOptional({ example: '23:00', description: 'Window end time HH:mm' })
  @IsString()
  @IsOptional()
  windowTo?: string;

  @ApiPropertyOptional({ enum: ['distance', 'price', 'rating', 'popularity'] })
  @IsString()
  @IsOptional()
  sort?: 'distance' | 'price' | 'rating' | 'popularity';

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsNumber()
  @Min(1)
  @Max(50)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({ description: 'Base64 cursor for pagination' })
  @IsString()
  @IsOptional()
  cursor?: string;
}
