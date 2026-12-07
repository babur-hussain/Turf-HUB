import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class UpdateProfileDto {
  @ApiPropertyOptional({ description: 'Display name', example: 'Rahul Sharma' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ description: 'Initial mobile number (E.164)', example: '+919876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+91[6-9]\d{9}$/, { message: 'Phone must be a valid +91 mobile number.' })
  phone?: string;

  @ApiPropertyOptional({ description: 'Initial email address', example: 'rahul@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @ApiPropertyOptional({
    description: 'Avatar URL or preset avatar token (empty string clears avatar)',
    example: 'https://cdn.turfhub.in/avatars/u123.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(/^(?:$|https?:\/\/.+|avatar:[a-z0-9-]+)$/, {
    message: 'Avatar URL must be empty, a valid http/https URL, or an avatar preset.',
  })
  avatarUrl?: string;

  @ApiPropertyOptional({
    description: 'Short player bio or playing tagline',
    example: 'Weekend box-cricket all-rounder and 7v7 midfielder.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  bio?: string;

  @ApiPropertyOptional({
    description: 'Preferred sports',
    example: ['FOOTBALL', 'CRICKET'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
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

  @ApiPropertyOptional({
    description: 'Home area / locality',
    example: 'Indiranagar',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  area?: string;

  @ApiPropertyOptional({
    description: 'Date of birth in YYYY-MM-DD format (empty clears)',
    example: '1998-06-15',
  })
  @IsOptional()
  @IsString()
  @Matches(/^(?:$|\d{4}-\d{2}-\d{2})$/, {
    message: 'Date of birth must be in YYYY-MM-DD format.',
  })
  dateOfBirth?: string;

  @ApiPropertyOptional({
    description: 'Player gender',
    enum: ['MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'],
  })
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== '')
  @IsIn(['MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'])
  gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY' | '' | null;

  @ApiPropertyOptional({
    description: 'Self-assessed playing skill level',
    enum: ['BEGINNER', 'INTERMEDIATE', 'COMPETITIVE', 'PRO'],
  })
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== '')
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'COMPETITIVE', 'PRO'])
  skillLevel?: 'BEGINNER' | 'INTERMEDIATE' | 'COMPETITIVE' | 'PRO' | '' | null;

  @ApiPropertyOptional({
    description: 'Preferred playing position or role',
    example: 'All-rounder / Midfielder',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  playingPosition?: string;

  @ApiPropertyOptional({
    description: 'Preferred jersey number (0-99, or null to clear)',
    example: 10,
  })
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsInt()
  @Min(0)
  @Max(99)
  jerseyNumber?: number | null;

  @ApiPropertyOptional({
    description: 'Preferred match time window',
    enum: ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'ANY'],
  })
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== '')
  @IsIn(['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'ANY'])
  preferredTimeSlot?: 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT' | 'ANY' | '' | null;

  @ApiPropertyOptional({
    description: 'Emergency contact person name',
    example: 'Amit Sharma',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  emergencyContactName?: string;

  @ApiPropertyOptional({
    description: 'Emergency contact phone number (10-15 digits or empty to clear)',
    example: '+919811122233',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^(?:$|\+?[0-9]{10,15})$/, {
    message: 'Emergency phone must be 10 to 15 digits.',
  })
  emergencyContactPhone?: string;

  @ApiPropertyOptional({
    description: 'Preferred app language locale',
    enum: ['en', 'hi'],
    example: 'en',
  })
  @IsOptional()
  @IsIn(['en', 'hi'])
  locale?: 'en' | 'hi';
}
