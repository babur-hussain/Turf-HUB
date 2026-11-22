import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsIn, IsInt, IsNotEmpty, Max, Min } from 'class-validator';
import { KycDocType } from '@turfhub/shared';

export class KycUploadUrlDto {
  @ApiProperty({ enum: KycDocType, example: KycDocType.PAN_CARD })
  @IsNotEmpty()
  @IsEnum(KycDocType)
  docType!: KycDocType;

  @ApiProperty({
    description: 'MIME type of document',
    example: 'application/pdf',
    enum: ['application/pdf', 'image/jpeg', 'image/png'],
  })
  @IsNotEmpty()
  @IsIn(['application/pdf', 'image/jpeg', 'image/png'], {
    message: 'contentType must be application/pdf, image/jpeg, or image/png',
  })
  contentType!: string;

  @ApiProperty({ description: 'File size in bytes (max 5 MB)', example: 1048576 })
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  @Max(5 * 1024 * 1024, { message: 'File size cannot exceed 5 MB' })
  sizeBytes!: number;
}
