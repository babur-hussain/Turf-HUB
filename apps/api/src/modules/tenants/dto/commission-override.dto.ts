import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, Max, Min } from 'class-validator';

export class CommissionOverrideDto {
  @ApiProperty({
    description: 'Platform commission in basis points (0 to 1000, where 250 = 2.5%)',
    example: 200,
  })
  @IsNotEmpty()
  @IsInt()
  @Min(0, { message: 'Commission cannot be negative' })
  @Max(1000, { message: 'Commission cannot exceed 1000 basis points (10%)' })
  commissionBps!: number;
}
