import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  IsEnum,
  IsNumber,
  Min,
  Max,
  ValidateNested,
  Length,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SportType } from '@turfhub/shared';

export class AddressDto {
  @ApiProperty({ example: 'Plot 14, Arera Hills' })
  @IsString()
  @IsNotEmpty()
  line1!: string;

  @ApiPropertyOptional({ example: 'Opposite Police HQ' })
  @IsString()
  @IsOptional()
  line2?: string;

  @ApiProperty({ example: 'Bhopal' })
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiProperty({ example: 'Madhya Pradesh' })
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: '462011' })
  @IsString()
  @Length(6, 6)
  pincode!: string;
}

export class LocationDto {
  @ApiProperty({ example: 23.2599, description: 'Latitude between 6.0 and 38.0' })
  @IsNumber()
  @Min(6.0)
  @Max(38.0)
  lat!: number;

  @ApiProperty({ example: 77.4126, description: 'Longitude between 68.0 and 98.0' })
  @IsNumber()
  @Min(68.0)
  @Max(98.0)
  lng!: number;
}

export class CancellationTierDto {
  @ApiProperty({ example: 6, description: 'Hours before booking start' })
  @IsNumber()
  @Min(0)
  hoursBeforeStart!: number;

  @ApiProperty({ example: 50, description: 'Refund percentage (0-100)' })
  @IsNumber()
  @Min(0)
  @Max(100)
  refundPercent!: number;
}

export class CancellationPolicyDto {
  @ApiProperty({ type: [CancellationTierDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  tiers!: CancellationTierDto[];
}

export class CreateVenueDto {
  @ApiProperty({ example: 'Bhopal Sports Arena' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'Premier turf facility with international standard pitch.' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({ enum: SportType, isArray: true })
  @IsArray()
  @IsEnum(SportType, { each: true })
  @IsOptional()
  sports?: SportType[];

  @ApiPropertyOptional({ type: [String], example: ['PARKING', 'CHANGING_ROOMS'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  amenities?: string[];

  @ApiPropertyOptional({ type: [String], example: ['https://images.unsplash.com/photo-1574629810360-7efbbe195018'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  photos?: string[];

  @ApiProperty({ type: AddressDto })
  @ValidateNested()
  @Type(() => AddressDto)
  address!: AddressDto;

  @ApiProperty({ type: LocationDto })
  @ValidateNested()
  @Type(() => LocationDto)
  location!: LocationDto;

  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  contact!: string;

  @ApiPropertyOptional({ type: [String], example: ['Non-marking shoes only'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  rules?: string[];

  @ApiPropertyOptional({ type: CancellationPolicyDto })
  @ValidateNested()
  @Type(() => CancellationPolicyDto)
  @IsOptional()
  cancellationPolicy?: CancellationPolicyDto;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', default: 'Asia/Kolkata' })
  @IsString()
  @IsOptional()
  timezone?: string;
}

export class UpdateVenueDto {
  @ApiPropertyOptional({ example: 'Bhopal Sports Arena' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 'Updated description' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: SportType, isArray: true })
  @IsArray()
  @IsEnum(SportType, { each: true })
  @IsOptional()
  sports?: SportType[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  amenities?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  photos?: string[];

  @ApiPropertyOptional({ type: AddressDto })
  @ValidateNested()
  @Type(() => AddressDto)
  @IsOptional()
  address?: AddressDto;

  @ApiPropertyOptional({ type: LocationDto })
  @ValidateNested()
  @Type(() => LocationDto)
  @IsOptional()
  location?: LocationDto;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsString()
  @IsOptional()
  contact?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  rules?: string[];

  @ApiPropertyOptional({ type: CancellationPolicyDto })
  @ValidateNested()
  @Type(() => CancellationPolicyDto)
  @IsOptional()
  cancellationPolicy?: CancellationPolicyDto;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsString()
  @IsOptional()
  timezone?: string;
}

export class ClosedDatesDto {
  @ApiProperty({ type: [String], example: ['2026-12-25', '2026-12-26'] })
  @IsArray()
  @IsString({ each: true })
  dates!: string[];

  @ApiPropertyOptional({ example: 'Christmas holiday' })
  @IsString()
  @IsOptional()
  reason?: string;
}

export class PhotoUploadUrlDto {
  @ApiProperty({ example: 'image/jpeg', enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsString()
  @IsNotEmpty()
  contentType!: string;

  @ApiProperty({ example: 1048576, description: 'File size in bytes (max 8MB)' })
  @IsNumber()
  @Min(1)
  @Max(8388608)
  sizeBytes!: number;
}

export class ConfirmPhotoDto {
  @ApiProperty({ example: 'tenants/123/venues/456/raw/photo.jpg' })
  @IsString()
  @IsNotEmpty()
  key!: string;
}

export class OrderPhotosDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  photoUrls!: string[];
}
