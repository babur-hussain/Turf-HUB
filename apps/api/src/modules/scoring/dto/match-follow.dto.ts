import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';

export class FollowMatchDto {
  @ApiPropertyOptional({ enum: ['ALL_EVENTS', 'MILESTONES', 'RESULT_ONLY'], default: 'MILESTONES' })
  @IsOptional()
  @IsEnum(['ALL_EVENTS', 'MILESTONES', 'RESULT_ONLY'])
  granularity?: 'ALL_EVENTS' | 'MILESTONES' | 'RESULT_ONLY';

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  muted?: boolean;
}
