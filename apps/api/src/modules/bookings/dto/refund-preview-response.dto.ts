import { ApiProperty } from '@nestjs/swagger';
import { CancellationPolicy } from '../../venues/schemas/venue.schema';

export class RefundPreviewResponseDto {
  @ApiProperty({ example: true })
  refundable!: boolean;

  @ApiProperty({ example: 14.5, description: 'Hours remaining until booking start time' })
  hoursBeforeStart!: number;

  @ApiProperty({ example: 100, description: 'Refund percentage (0, 50, 100)' })
  refundPercent!: number;

  @ApiProperty({ example: 200000, description: 'Refund amount in integer paise' })
  refundPaise!: number;

  @ApiProperty({ example: 0, description: 'Amount retained by turf/platform in paise' })
  retainedPaise!: number;

  @ApiProperty({ example: 200000, description: 'Original total booking price in paise' })
  originalTotalPaise!: number;

  @ApiProperty()
  cancellationPolicy!: CancellationPolicy;

  @ApiProperty({ example: '2026-12-01T10:00:00.000Z', nullable: true })
  cancellationCutoff!: Date | null;
}
