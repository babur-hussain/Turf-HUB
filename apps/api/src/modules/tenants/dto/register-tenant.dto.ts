import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { BusinessType } from '@turfhub/shared';

export class RegisterTenantDto {
  @ApiProperty({ description: 'Commercial business/facility name', example: 'Apex Sports Arena' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  businessName!: string;

  @ApiProperty({ enum: BusinessType, example: BusinessType.PROPRIETORSHIP })
  @IsNotEmpty()
  @IsEnum(BusinessType)
  businessType!: BusinessType;

  @ApiProperty({ description: 'Contact phone number with +91', example: '+919876543210' })
  @IsNotEmpty()
  @Matches(/^\+91[6-9]\d{9}$/, {
    message: 'contactPhone must be a valid Indian mobile number with +91',
  })
  contactPhone!: string;

  @ApiProperty({ description: 'Contact email address', example: 'owner@apexsports.in' })
  @IsNotEmpty()
  @IsEmail()
  contactEmail!: string;

  @ApiProperty({ description: 'Operating city', example: 'Bengaluru' })
  @IsNotEmpty()
  @IsString()
  city!: string;

  @ApiProperty({ description: 'Operating state', example: 'Karnataka' })
  @IsNotEmpty()
  @IsString()
  state!: string;

  @ApiPropertyOptional({ description: 'Address line 1', example: '12th Cross, Indiranagar' })
  @IsOptional()
  @IsString()
  line1?: string;

  @ApiPropertyOptional({ description: 'Postal code', example: '560038' })
  @IsOptional()
  @IsString()
  pincode?: string;

  @ApiProperty({ description: 'Terms of service acceptance flag', example: true })
  @Equals(true, { message: 'You must accept the terms and conditions' })
  acceptTerms!: boolean;

  @ApiProperty({ description: 'Accepted terms version string', example: '1.0' })
  @IsNotEmpty()
  @IsString()
  termsVersion!: string;
}
