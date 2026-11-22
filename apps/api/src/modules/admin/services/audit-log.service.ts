import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLog, AuditLogDocument } from '../schemas/audit-log.schema';

export interface RecordAuditLogParams {
  actorId: string | Types.ObjectId;
  tenantId?: string | Types.ObjectId;
  action: string;
  entity: string;
  entityId: string;
  before?: Record<string, any>;
  after?: Record<string, any>;
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
  ) {}

  /**
   * Records an immutable audit log entry.
   */
  async record(params: RecordAuditLogParams): Promise<AuditLogDocument> {
    try {
      const safeActorId = Types.ObjectId.isValid(params.actorId)
        ? new Types.ObjectId(params.actorId)
        : new Types.ObjectId();
      const safeTenantId =
        params.tenantId && Types.ObjectId.isValid(params.tenantId)
          ? new Types.ObjectId(params.tenantId)
          : undefined;

      const log = await this.auditLogModel.create({
        actorId: safeActorId,
        tenantId: safeTenantId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        before: params.before,
        after: params.after,
        ip: params.ip,
        userAgent: params.userAgent,
      });

      this.logger.log(
        `Audit Log [${params.action}] on ${params.entity}:${params.entityId} by actor=${params.actorId}`,
      );
      return log;
    } catch (err) {
      this.logger.error(`Failed to record audit log: ${(err as Error).message}`, err);
      throw err;
    }
  }
}
