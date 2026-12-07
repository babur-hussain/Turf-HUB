import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { AdminPricingPolicyPatchDto } from '../../pricing/dto/pricing.dto';

export class ScoringSettingsPatchDto {
  @ApiProperty({ type: [String], description: 'Typed value for scoring.enabledPacks' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  enabledPacks?: string[];
}

export class UpdateAdminSettingsDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 3000, example: 250 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3000)
  defaultCommissionBps?: number;

  @ApiPropertyOptional({ minimum: 0, example: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  refundThresholdPaise?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 720, example: 24 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  transferHoldHours?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  maintenanceMode?: boolean;

  @ApiPropertyOptional({ type: ScoringSettingsPatchDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ScoringSettingsPatchDto)
  scoring?: ScoringSettingsPatchDto;

  @ApiPropertyOptional({ type: AdminPricingPolicyPatchDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => AdminPricingPolicyPatchDto)
  pricingPolicy?: AdminPricingPolicyPatchDto;

  @ApiProperty({
    minLength: 10,
    maxLength: 500,
    example: 'Enable kabaddi and adjust default commission',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}
