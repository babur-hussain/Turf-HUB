import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @ApiPropertyOptional({ description: 'Display name', example: 'Rahul Sharma' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ description: 'Initial mobile number (E.164)', example: '+919876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+91[6-9]\d{9}$/, { message: 'Phone must be a valid +91 mobile number.' })
  phone?: string;

  @ApiPropertyOptional({
    description: 'Avatar URL',
    example: 'https://cdn.turfhub.in/avatars/u123.jpg',
  })
  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @ApiPropertyOptional({
    description: 'Preferred sports',
    example: ['FOOTBALL', 'CRICKET'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  preferredSports?: string[];

  @ApiPropertyOptional({
    description: 'Preferred city',
    example: 'Bengaluru',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  preferredCity?: string;
}
