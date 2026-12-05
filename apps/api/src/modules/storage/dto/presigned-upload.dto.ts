import { IsString, IsNotEmpty, IsOptional, IsIn, MaxLength, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const ALLOWED_UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export class PresignedUploadDto {
  @ApiProperty({ example: 'review-photo.jpg' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @Matches(/^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i, {
    message: 'Only .jpg, .jpeg, .png, or .webp filenames are allowed.',
  })
  filename!: string;

  @ApiProperty({ example: 'image/jpeg', enum: ALLOWED_UPLOAD_CONTENT_TYPES })
  @IsString()
  @IsNotEmpty()
  @IsIn(ALLOWED_UPLOAD_CONTENT_TYPES, {
    message: 'Unsupported contentType. Only JPEG, PNG, and WebP images are allowed.',
  })
  contentType!: string;

  @ApiPropertyOptional({ example: 'turfhub-public', description: 'Ignored server-side' })
  @IsOptional()
  @IsString()
  bucket?: string;
}
