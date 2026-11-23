import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class ExtraRecipientDto {
  @IsString()
  name!: string;

  @IsString()
  phone!: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsBoolean()
  whatsappConsent!: boolean;
}

export class UpdateOwnerNotificationSettingsDto {
  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  alertPhone?: string;

  @ApiPropertyOptional({ example: 'alerts@arena.in' })
  @IsOptional()
  @IsEmail()
  alertEmail?: string;

  @ApiPropertyOptional({
    description: 'Up to 3 extra manager/staff recipients',
    type: [ExtraRecipientDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3, { message: 'A maximum of 3 extra recipients is allowed' })
  @ValidateNested({ each: true })
  @Type(() => ExtraRecipientDto)
  extraRecipients?: ExtraRecipientDto[];
}
