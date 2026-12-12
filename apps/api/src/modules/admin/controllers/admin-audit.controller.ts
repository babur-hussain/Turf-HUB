import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { escapeRegex } from '../../../common/utils/regex.util';
import { UserRole } from '@turfhub/shared';
import { AuditLog, AuditLogDocument } from '../schemas/audit-log.schema';

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/audit')
export class AdminAuditController {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List platform audit logs with actor attribution' })
  @ApiResponse({ status: 200, description: 'Audit log entries list' })
  async listLogs(
    @Query('search') search?: string,
    @Query('entity') entity?: string,
    @Query('limit') limit = 50,
  ) {
    const filter: Record<string, any> = {};

    if (entity) {
      filter.entity = entity;
    }

    if (search && search.trim()) {
      const safeSearch = escapeRegex(search.trim().slice(0, 100));
      filter.$or = [
        { action: { $regex: safeSearch, $options: 'i' } },
        { entityId: { $regex: safeSearch, $options: 'i' } },
        { ip: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const items = await this.auditLogModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(limit) || 50, 100))
      .populate('actorId', 'name email phone roles')
      .lean()
      .exec();

    return items.map((item: any) => ({
      id: item._id.toString(),
      action: item.action,
      actorEmail: item.actorId?.email || 'system@turfhub.in',
      actorRole: item.actorId?.roles?.[0] || 'SYSTEM',
      targetEntity: item.entity,
      targetId: item.entityId,
      reason: item.after?.reason || item.before?.reason || 'Administrative action performed',
      ipAddress: item.ip || '127.0.0.1',
      timestamp: item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString(),
      beforeSnapshot: item.before,
      afterSnapshot: item.after,
    }));
  }
}
