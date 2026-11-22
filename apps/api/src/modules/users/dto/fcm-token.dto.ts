import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class FcmTokenDto {
  @ApiProperty({
    description: 'Firebase Cloud Messaging device push registration token',
    example: 'f72k3...xyz',
  })
  @IsNotEmpty()
  @IsString()
  token!: string;
}
