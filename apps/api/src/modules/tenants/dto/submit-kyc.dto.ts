import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsNotEmptyObject,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';

export class RegisteredAddressDto {
  @ApiProperty({ example: 'Suite 404, Prestige Towers' })
  @IsNotEmpty()
  @IsString()
  line1!: string;

  @ApiPropertyOptional({ example: 'MG Road' })
  @IsOptional()
  @IsString()
  line2?: string;

  @ApiProperty({ example: 'Bengaluru' })
  @IsNotEmpty()
  @IsString()
  city!: string;

  @ApiProperty({ example: 'Karnataka' })
  @IsNotEmpty()
  @IsString()
  state!: string;

  @ApiProperty({ example: '560001' })
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'pincode must be 6 digits' })
  pincode!: string;
}

export class SettlementBankDto {
  @ApiProperty({ description: 'Beneficiary bank account number', example: '919876543210' })
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{9,18}$/, { message: 'accountNumber must be between 9 and 18 digits' })
  accountNumber!: string;

  @ApiProperty({ description: 'Bank IFSC code', example: 'HDFC0000317' })
  @IsNotEmpty()
  @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/, {
    message: 'ifsc must be a valid Indian IFSC code (e.g. HDFC0000317)',
  })
  ifsc!: string;

  @ApiProperty({
    description: 'Name as per bank account records',
    example: 'Apex Sports Arena LLP',
  })
  @IsNotEmpty()
  @IsString()
  beneficiaryName!: string;
}

export class StakeholderDto {
  @ApiProperty({ description: 'Name of director / authorized signatory', example: 'Rahul Sharma' })
  @IsNotEmpty()
  @IsString()
  name!: string;

  @ApiProperty({ example: 'rahul@apexsports.in' })
  @IsNotEmpty()
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '+919876543210' })
  @IsNotEmpty()
  @Matches(/^\+91[6-9]\d{9}$/, { message: 'phone must be a valid Indian phone with +91' })
  phone!: string;

  @ApiPropertyOptional({ example: 'ABCDE1234F' })
  @IsOptional()
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, { message: 'stakeholder PAN must be valid' })
  pan?: string;
}

export class SubmitKycDto {
  @ApiProperty({ description: 'Business or individual PAN', example: 'AAAPA1234A' })
  @IsNotEmpty()
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, {
    message: 'pan must be a valid Indian PAN (e.g. AAAPA1234A)',
  })
  pan!: string;

  @ApiPropertyOptional({ description: 'GSTIN number', example: '29AAAPA1234A1Z5' })
  @IsOptional()
  @Matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, {
    message: 'gstin must be a valid 15-character Indian GSTIN',
  })
  gstin?: string;

  @ApiProperty({ description: 'Official legal registered name', example: 'Apex Sports Arena LLP' })
  @IsNotEmpty()
  @IsString()
  legalName!: string;

  @ApiProperty({ type: RegisteredAddressDto })
  @IsNotEmptyObject()
  @ValidateNested()
  @Type(() => RegisteredAddressDto)
  registeredAddress!: RegisteredAddressDto;

  @ApiProperty({ type: SettlementBankDto })
  @IsNotEmptyObject()
  @ValidateNested()
  @Type(() => SettlementBankDto)
  bank!: SettlementBankDto;

  @ApiProperty({ type: StakeholderDto })
  @IsNotEmptyObject()
  @ValidateNested()
  @Type(() => StakeholderDto)
  stakeholder!: StakeholderDto;
}
