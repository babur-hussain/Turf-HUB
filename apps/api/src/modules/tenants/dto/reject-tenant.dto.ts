import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectTenantDto {
  @ApiProperty({
    description: 'Reason for rejection or suspension',
    example: 'Bank account beneficiary name does not match legal entity PAN.',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(300)
  reason!: string;
}
