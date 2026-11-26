import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RevealPiiDto {
  @ApiProperty({ enum: ['USER', 'CUSTOMER', 'TENANT'], example: 'CUSTOMER' })
  @IsIn(['USER', 'CUSTOMER', 'TENANT'])
  @IsNotEmpty()
  entity!: 'USER' | 'CUSTOMER' | 'TENANT';

  @ApiProperty({ description: 'Entity unique identifier (ID or Code)', example: '64f1a2b3c4d5e6f7a8b9c0d1' })
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ enum: ['phone', 'email', 'pan', 'bankAccount'], example: 'phone' })
  @IsIn(['phone', 'email', 'pan', 'bankAccount'])
  @IsNotEmpty()
  field!: 'phone' | 'email' | 'pan' | 'bankAccount';

  @ApiPropertyOptional({ description: 'Operational reason for unmasking PII' })
  @IsString()
  @IsOptional()
  reason?: string;
}
