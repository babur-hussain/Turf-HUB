import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MatchVisibility } from '../schemas/match.schema';

export class TeamSetupDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  teamId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(12)
  shortName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  colour?: string;
}

export class ParticipantSetupDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  participantId!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  teamId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGuest?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMinor?: boolean;
}

export class CreateMatchDto {
  @ApiProperty()
  @IsMongoId()
  venueId!: string;

  @ApiProperty()
  @IsMongoId()
  groundId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  bookingId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sport!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variant?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  configOverrides?: Record<string, unknown>;

  @ApiPropertyOptional({ enum: ['QUICK', 'STANDARD', 'DETAILED'] })
  @IsOptional()
  @IsEnum(['QUICK', 'STANDARD', 'DETAILED'])
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiProperty()
  @IsDateString()
  scheduledAt!: string;

  @ApiProperty({ type: [TeamSetupDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => TeamSetupDto)
  teams!: TeamSetupDto[];

  @ApiPropertyOptional({ type: [ParticipantSetupDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(44)
  @ValidateNested({ each: true })
  @Type(() => ParticipantSetupDto)
  participants?: ParticipantSetupDto[];

  @ApiPropertyOptional({ enum: MatchVisibility })
  @IsOptional()
  @IsEnum(MatchVisibility)
  visibility?: MatchVisibility;
}

export class UpdateMatchDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledAt?: string;

  @ApiPropertyOptional({ enum: MatchVisibility })
  @IsOptional()
  @IsEnum(MatchVisibility)
  visibility?: MatchVisibility;

  @ApiPropertyOptional({ type: [TeamSetupDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => TeamSetupDto)
  teams?: TeamSetupDto[];

  @ApiPropertyOptional({ type: [ParticipantSetupDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ParticipantSetupDto)
  participants?: ParticipantSetupDto[];
}

export class OwnerMatchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  venueId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groundId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sport?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  bookingId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AppendEventDto {
  @ApiProperty()
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  eventId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  type!: string;

  @ApiProperty()
  @IsObject()
  payload!: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  clientAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  replacesSeq?: number;
}

export class AppendEventBatchDto {
  @ApiProperty({ type: [AppendEventDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AppendEventDto)
  events!: AppendEventDto[];
}

export class UndoMatchDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  count?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  targetSeq?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;
}

export class ReplacementEventDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  replacesSeq?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  type!: string;

  @ApiProperty()
  @IsObject()
  payload!: Record<string, unknown>;
}

export class CorrectionBatchDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  voidSeqs!: number[];

  @ApiPropertyOptional({ type: [ReplacementEventDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(19)
  @ValidateNested({ each: true })
  @Type(() => ReplacementEventDto)
  replacements?: ReplacementEventDto[];

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;
}

export class LifecycleActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;
}

export class AbandonMatchDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;
}

export class TakeoverLeaseDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class AddParticipantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  participantId?: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  displayName!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  teamId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGuest?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMinor?: boolean;
}

export class RemoveParticipantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class ClaimParticipantDto {
  @ApiProperty()
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  code!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isMinor?: boolean;
}

export class AdminMatchQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  tenantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sport?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  flaggedNames?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  isHidden?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AdminHideMatchDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class AdminCorrectMatchDto {
  @ApiPropertyOptional({ type: [Number] })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  voidSeqs?: number[];

  @ApiPropertyOptional({ type: [ReplacementEventDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReplacementEventDto)
  replacements?: ReplacementEventDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  resultOverride?: Record<string, unknown>;

  @ApiProperty()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class LiveMatchesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  venueId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sport?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class ChangeDepthDto {
  @ApiProperty({ enum: ['QUICK', 'STANDARD', 'DETAILED'] })
  @IsEnum(['QUICK', 'STANDARD', 'DETAILED'])
  depth!: 'QUICK' | 'STANDARD' | 'DETAILED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSeq?: number;
}

export class OwnerSuggestionsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  groundId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  bookingId?: string;
}

export class OwnerMatchEventsQueryDto {
  @ApiPropertyOptional({ description: 'Fetch events strictly older than this seq' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cursor?: number;

  @ApiPropertyOptional({ default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class RecentParticipantsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  q?: string;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class BookingsForScoringQueryDto {
  @ApiPropertyOptional({ description: 'ISO YYYY-MM-DD date in tenant timezone (defaults today)' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  venueId?: string;
}
