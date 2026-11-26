import {
  Controller,
  Post,
  Body,
  Req,
  Ip,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@turfhub/shared';
import { PiiRevealService } from '../services/pii-reveal.service';
import { RevealPiiDto } from '../dto/reveal-pii.dto';

@ApiTags('Admin PII Governance')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/reveal')
export class PiiRevealController {
  constructor(private readonly piiRevealService: PiiRevealService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Unmask sensitive customer or owner PII (Admin only)',
    description:
      'Returns unmasked phone, email, PAN or bank account. Logs an audit entry and enforces 30 reveals/hr rate limit.',
  })
  @ApiResponse({ status: 200, description: 'Unmasked value with expiration metadata' })
  async revealPii(
    @Body() dto: RevealPiiDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const adminId = req.user?.userId || req.user?.uid || 'admin';
    return this.piiRevealService.revealPii(dto, adminId, ip, userAgent);
  }
}
