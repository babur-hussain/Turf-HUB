import { IsBoolean, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateTenantFeaturesDto {
  @ApiPropertyOptional({ description: 'Enable or disable Score Manager for this tenant' })
  @IsOptional()
  @IsBoolean()
  scoring?: boolean;
}
