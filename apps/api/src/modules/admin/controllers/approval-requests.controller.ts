import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  Ip,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@turfhub/shared';
import { ApprovalRequestsService } from '../services/approval-requests.service';
import { CreateApprovalRequestDto, RejectApprovalRequestDto } from '../dto/create-approval-request.dto';
import { ApprovalStatus } from '../schemas/approval-request.schema';

@ApiTags('Admin Maker-Checker Approvals')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/approvals')
export class ApprovalRequestsController {
  constructor(private readonly approvalsService: ApprovalRequestsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit high-risk action for maker-checker dual approval (Admin only)' })
  @ApiResponse({ status: 201, description: 'Approval request created and awaiting secondary checker' })
  async create(
    @Body() dto: CreateApprovalRequestDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const adminId = req.user?.userId || req.user?.uid || 'admin';
    const adminName = req.user?.displayName || req.user?.name || req.user?.email || 'Admin User';
    return this.approvalsService.create(dto, adminId, adminName, ip, userAgent);
  }

  @Get()
  @ApiOperation({ summary: 'List maker-checker approval requests with queues (Admin only)' })
  @ApiResponse({ status: 200, description: 'Paginated list of approval requests' })
  async list(
    @Query('status') status?: ApprovalStatus,
    @Query('tab') tab?: 'pending_my_approval' | 'my_requests' | 'history',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Req() req?: any,
  ) {
    const currentAdminId = req.user?.userId || req.user?.uid || 'admin';
    return this.approvalsService.list(
      {
        status,
        tab,
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 50,
      },
      currentAdminId,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of an approval request (Admin only)' })
  @ApiResponse({ status: 200, description: 'Approval request details' })
  async getById(@Param('id') id: string) {
    return this.approvalsService.getById(id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Secondary admin approves and transactionally executes high-risk action' })
  @ApiResponse({ status: 200, description: 'Action approved and executed' })
  async approve(
    @Param('id') id: string,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const decidingAdminId = req.user?.userId || req.user?.uid || 'admin';
    const decidingAdminName = req.user?.displayName || req.user?.name || req.user?.email || 'Checker Admin';
    return this.approvalsService.approveAndExecute(id, decidingAdminId, decidingAdminName, ip, userAgent);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Secondary admin rejects high-risk action request with reason' })
  @ApiResponse({ status: 200, description: 'Action rejected' })
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectApprovalRequestDto,
    @Req() req: any,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const decidingAdminId = req.user?.userId || req.user?.uid || 'admin';
    const decidingAdminName = req.user?.displayName || req.user?.name || req.user?.email || 'Checker Admin';
    return this.approvalsService.reject(id, dto, decidingAdminId, decidingAdminName, ip, userAgent);
  }
}
