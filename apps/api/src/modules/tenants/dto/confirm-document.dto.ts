import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { KycDocType } from '@turfhub/shared';

export class ConfirmDocumentDto {
  @ApiProperty({ enum: KycDocType, example: KycDocType.PAN_CARD })
  @IsNotEmpty()
  @IsEnum(KycDocType)
  docType!: KycDocType;

  @ApiProperty({
    description: 'S3 Key of uploaded file',
    example: 'tenants/6738914b301a2f0001000001/kyc/PAN_CARD/d8a4f9...pdf',
  })
  @IsNotEmpty()
  @IsString()
  key!: string;
}
