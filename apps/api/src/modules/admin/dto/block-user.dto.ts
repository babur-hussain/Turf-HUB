import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BlockUserDto {
  @ApiProperty({
    description: 'Reason for suspending/blocking the user account',
    example: 'Fraudulent booking activity reported by venue',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  reason!: string;
}
