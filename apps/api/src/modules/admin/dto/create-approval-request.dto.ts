import { IsEnum, IsNotEmpty, IsObject, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ApprovalAction } from '../schemas/approval-request.schema';

export class CreateApprovalRequestDto {
  @ApiProperty({ enum: ApprovalAction, example: ApprovalAction.FORCE_REFUND })
  @IsEnum(ApprovalAction)
  @IsNotEmpty()
  action!: ApprovalAction;

  @ApiProperty({ description: 'Action-specific parameters (e.g. bookingId, tenantId, refundAmountPaise)' })
  @IsObject()
  @IsNotEmpty()
  params!: Record<string, any>;

  @ApiProperty({ description: 'Detailed reason explaining the necessity of this high-risk action', minLength: 10 })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Reason must be at least 10 characters long' })
  reason!: string;
}

export class RejectApprovalRequestDto {
  @ApiProperty({ description: 'Detailed reason for rejecting the approval request', minLength: 10 })
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Rejection reason must be at least 10 characters long' })
  reason!: string;
}
