import { IsMongoId, IsNotEmpty, IsNumber, IsString, Min, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ValidateCouponDto {
  @ApiProperty({ example: 'SAVE20' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiPropertyOptional({ example: '60d0fe4f5311236168a109ca' })
  @ValidateIf(o => !o.groundId)
  @IsMongoId({ message: 'Valid venueId or groundId is required to validate a coupon.' })
  venueId?: string;

  @ApiPropertyOptional({ example: '60d0fe4f5311236168a109cb' })
  @ValidateIf(o => !o.venueId)
  @IsMongoId({ message: 'Valid venueId or groundId is required to validate a coupon.' })
  groundId?: string;

  @ApiProperty({ example: 200000, description: 'Order total in paise' })
  @IsNumber()
  @Min(0)
  totalPaise!: number;
}
