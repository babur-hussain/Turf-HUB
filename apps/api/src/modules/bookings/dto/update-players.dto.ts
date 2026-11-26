import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, ValidateNested } from 'class-validator';
import { PlayerItemDto } from './create-booking.dto';

export class UpdatePlayersDto {
  @ApiPropertyOptional({ type: [PlayerItemDto], description: 'Updated squad roster' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlayerItemDto)
  players?: PlayerItemDto[];

  @ApiPropertyOptional({ example: 'Warriors FC' })
  @IsOptional()
  @IsString()
  teamName?: string;
}
