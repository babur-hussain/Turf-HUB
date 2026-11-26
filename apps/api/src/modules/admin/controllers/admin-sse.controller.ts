import { Controller, Sse, MessageEvent, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@turfhub/shared';
import { AdminSseService } from '../services/admin-sse.service';

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/sse')
export class AdminSseController {
  constructor(private readonly adminSseService: AdminSseService) {}

  @Sse('stream')
  @ApiOperation({
    summary: 'Stream live admin platform operational events via SSE',
    description:
      'Provides a real-time event stream for the Admin Console covering bookings, payments, payouts, KYC, and approvals without manual polling.',
  })
  streamEvents(@Req() req: Request): Observable<MessageEvent> {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    return this.adminSseService.createStream(clientIp);
  }
}
