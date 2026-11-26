import { IsString, IsNotEmpty, IsNumber, Min, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ValidateCouponDto {
  @ApiProperty({ example: 'SAVE20' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiPropertyOptional({ example: '60d0fe4f5311236168a109ca' })
  @IsOptional()
  @IsString()
  venueId?: string;

  @ApiPropertyOptional({ example: '60d0fe4f5311236168a109cb' })
  @IsOptional()
  @IsString()
  groundId?: string;

  @ApiProperty({ example: 200000, description: 'Order total in paise' })
  @IsNumber()
  @Min(0)
  totalPaise!: number;
}
