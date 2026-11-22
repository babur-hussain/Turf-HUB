import { IsString, IsNotEmpty, IsOptional, IsEnum, IsNumber, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { VenueStatus } from '@turfhub/shared';

export class AdminVenueQueryDto {
  @ApiPropertyOptional({ enum: VenueStatus })
  @IsEnum(VenueStatus)
  @IsOptional()
  status?: VenueStatus;

  @ApiPropertyOptional({ example: 'Bhopal' })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiPropertyOptional({ example: '65f1234567890abcdef12345' })
  @IsString()
  @IsOptional()
  tenantId?: string;

  @ApiPropertyOptional({ example: 20, default: 20 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({ example: 0, default: 0 })
  @IsNumber()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  skip?: number;
}

export class RejectVenueDto {
  @ApiProperty({ example: 'Photos do not clearly depict the turf boundaries and safety netting.' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class PauseVenueDto {
  @ApiPropertyOptional({ example: 'Under administrative safety inspection' })
  @IsString()
  @IsOptional()
  reason?: string;
}
