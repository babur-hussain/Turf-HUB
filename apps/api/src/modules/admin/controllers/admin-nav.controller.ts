import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '@turfhub/shared';
import { Tenant, TenantDocument } from '../../tenants/schemas/tenant.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { Transfer, TransferDocument } from '../../payments/schemas/transfer.schema';
import { ApprovalRequest, ApprovalRequestDocument } from '../schemas/approval-request.schema';

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/nav-counts')
export class AdminNavController {
  constructor(
    @InjectModel(Tenant.name) private readonly tenantModel: Model<TenantDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Transfer.name) private readonly transferModel: Model<TransferDocument>,
    @InjectModel(ApprovalRequest.name) private readonly approvalModel: Model<ApprovalRequestDocument>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get dynamic badge counts for admin navigation sidebar' })
  @ApiResponse({ status: 200, description: 'Live operational badge counts' })
  async getNavCounts() {
    const [pendingTenants, pendingVenues, onHoldTransfers, pendingApprovals] = await Promise.all([
      this.tenantModel.countDocuments({ status: { $in: ['PENDING', 'PENDING_APPROVAL'] } }).exec().catch(() => 0),
      this.venueModel.countDocuments({ status: { $in: ['PENDING_REVIEW', 'PENDING_APPROVAL'] } }, { bypassTenantGuard: true } as any).exec().catch(() => 0),
      this.transferModel.countDocuments({ onHold: true }, { bypassTenantGuard: true } as any).exec().catch(() => 0),
      this.approvalModel.countDocuments({ status: 'PENDING' }).exec().catch(() => 0),
    ]);

    return {
      pendingTenants,
      pendingVenues,
      onHoldTransfers,
      pendingApprovals,
    };
  }
}
