import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ClaimTvPairingDto {
  @ApiProperty({ example: 'K7M4XP' })
  @IsString()
  @Length(6, 8)
  code!: string;

  @ApiProperty()
  @IsMongoId()
  venueId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groundId?: string;

  @ApiProperty({ example: 'Clubhouse Main TV' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;
}

export class UpdateTvDisplayDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groundId?: string | null;

  @ApiPropertyOptional({ enum: ['AUTO', 'PINNED', 'IDLE'] })
  @IsOptional()
  @IsEnum(['AUTO', 'PINNED', 'IDLE'])
  mode?: 'AUTO' | 'PINNED' | 'IDLE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  pinnedMatchId?: string | null;

  @ApiPropertyOptional({ enum: ['dark', 'light', 'high-contrast'] })
  @IsOptional()
  @IsEnum(['dark', 'light', 'high-contrast'])
  theme?: 'dark' | 'light' | 'high-contrast';

  @ApiPropertyOptional({ enum: ['en', 'hi'] })
  @IsOptional()
  @IsEnum(['en', 'hi'])
  lang?: 'en' | 'hi';
}

export class TvPairStatusQueryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  secret!: string;
}
