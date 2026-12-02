import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ApprovalRequest,
  ApprovalRequestDocument,
  ApprovalStatus,
  ApprovalAction,
} from '../schemas/approval-request.schema';
import {
  CreateApprovalRequestDto,
  RejectApprovalRequestDto,
} from '../dto/create-approval-request.dto';
import { AuditLogService } from './audit-log.service';
import { AdminTenantService } from '../../tenants/services/admin-tenant.service';
import { TransferService } from '../../payments/services/transfer.service';
import { RefundSagaService } from '../../payments/services/refund-saga.service';
import { ScoringService } from '../../scoring/services/scoring.service';

@Injectable()
export class ApprovalRequestsService {
  private readonly logger = new Logger(ApprovalRequestsService.name);

  constructor(
    @InjectModel(ApprovalRequest.name)
    private readonly approvalModel: Model<ApprovalRequestDocument>,
    private readonly auditLogService: AuditLogService,
    @Inject(forwardRef(() => AdminTenantService))
    private readonly adminTenantService: AdminTenantService,
    @Inject(forwardRef(() => TransferService))
    private readonly transferService: TransferService,
    @Inject(forwardRef(() => RefundSagaService))
    private readonly refundSagaService: RefundSagaService,
    @Inject(forwardRef(() => ScoringService))
    private readonly scoringService: ScoringService,
  ) {}

  async create(
    dto: CreateApprovalRequestDto,
    adminId: string,
    adminName: string,
    ip?: string,
    userAgent?: string,
  ): Promise<ApprovalRequestDocument> {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24-hour expiry

    const fallbackAdminOid = new Types.ObjectId('6b0346225ff3426f0756a82c');
    const safeAdminOid = Types.ObjectId.isValid(adminId)
      ? new Types.ObjectId(adminId)
      : fallbackAdminOid;

    const request = await this.approvalModel.create({
      action: dto.action,
      params: dto.params,
      reason: dto.reason,
      requestedBy: safeAdminOid,
      requestedByName: adminName,
      status: ApprovalStatus.PENDING,
      expiresAt,
    });

    await this.auditLogService.record({
      actorId: adminId,
      action: 'APPROVAL_REQUEST_CREATED',
      entity: 'ApprovalRequest',
      entityId: request.id.toString(),
      after: {
        action: dto.action,
        reason: dto.reason,
        params: dto.params,
      },
      ip,
      userAgent,
    });

    this.logger.log(
      `Approval request ${request.id} created for action ${dto.action} by ${adminName}`,
    );
    return request;
  }

  async list(
    params: {
      status?: ApprovalStatus;
      tab?: 'pending_my_approval' | 'my_requests' | 'history';
      page?: number;
      limit?: number;
    },
    currentAdminId: string,
  ) {
    const page = params.page || 1;
    const limit = params.limit || 50;
    const skip = (page - 1) * limit;

    const filter: Record<string, any> = {};

    if (params.tab === 'pending_my_approval') {
      filter.status = ApprovalStatus.PENDING;
      if (Types.ObjectId.isValid(currentAdminId)) {
        filter.requestedBy = { $ne: new Types.ObjectId(currentAdminId) };
      }
      filter.expiresAt = { $gt: new Date() };
    } else if (params.tab === 'my_requests') {
      if (Types.ObjectId.isValid(currentAdminId)) {
        filter.requestedBy = new Types.ObjectId(currentAdminId);
      }
    } else if (params.tab === 'history') {
      filter.status = {
        $in: [
          ApprovalStatus.APPROVED,
          ApprovalStatus.REJECTED,
          ApprovalStatus.EXPIRED,
          ApprovalStatus.EXECUTED,
        ],
      };
    } else if (params.status) {
      filter.status = params.status;
    }

    const [items, total] = await Promise.all([
      this.approvalModel
        .find(filter)
        .populate('requestedBy', 'name email displayName')
        .populate('decidedBy', 'name email displayName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.approvalModel.countDocuments(filter),
    ]);

    return {
      data: items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getById(id: string): Promise<ApprovalRequestDocument> {
    const request = await this.approvalModel.findById(id);
    if (!request) {
      throw new NotFoundException('Approval request not found');
    }
    return request;
  }

  async approveAndExecute(
    id: string,
    decidingAdminId: string,
    decidingAdminName: string,
    ip?: string,
    userAgent?: string,
  ): Promise<any> {
    const request = await this.approvalModel.findById(id);
    if (!request) {
      throw new NotFoundException('Approval request not found');
    }

    if (request.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(`Approval request is already in status ${request.status}`);
    }

    if (new Date() > request.expiresAt) {
      request.status = ApprovalStatus.EXPIRED;
      await request.save();
      throw new BadRequestException('Approval request has expired (exceeded 24h)');
    }

    // 1. Two-Person Maker-Checker Rule: Requester cannot self-approve
    if (String(request.requestedBy) === String(decidingAdminId)) {
      throw new ForbiddenException({
        code: 'SELF_APPROVAL_FORBIDDEN',
        message: 'Dual-control violation: You cannot approve an approval request you initiated.',
      });
    }

    // 2. Execute underlying action
    let executionResult: any;
    try {
      if (
        request.action === ApprovalAction.FORCE_REFUND ||
        request.action === ApprovalAction.MANUAL_REFUND
      ) {
        executionResult = await this.refundSagaService.forceAdminRefund(
          request.params.bookingId,
          decidingAdminId,
        );
      } else if (request.action === ApprovalAction.EARLY_TRANSFER_RELEASE) {
        executionResult = await this.transferService.releaseTransferHold(
          request.params.transferId,
          decidingAdminId,
        );
      } else if (request.action === ApprovalAction.COMMISSION_OVERRIDE) {
        executionResult = await this.adminTenantService.overrideCommission(
          request.params.tenantId,
          request.params.commissionBps,
          decidingAdminId,
          ip,
          userAgent,
        );
      } else if (request.action === ApprovalAction.SUSPEND_TENANT_WITH_BOOKINGS) {
        executionResult = await this.adminTenantService.suspendTenant(
          request.params.tenantId,
          request.reason,
          decidingAdminId,
          ip,
          userAgent,
        );
      } else if (request.action === ApprovalAction.CORRECT_MATCH_RESULT) {
        executionResult = await this.scoringService.adminCorrectMatch(
          request.params.matchId,
          decidingAdminId,
          request.params.dto,
          ip,
          userAgent,
        );
      }
    } catch (err: any) {
      request.executionError = err.message || 'Execution failed';
      await request.save();
      throw new BadRequestException(`Failed to execute approved action: ${err.message}`);
    }

    // 3. Mark Approved and Executed
    request.status = ApprovalStatus.EXECUTED;
    request.decidedBy = new Types.ObjectId(decidingAdminId);
    request.decidedByName = decidingAdminName;
    request.decidedAt = new Date();
    request.executedAt = new Date();

    const auditLog = await this.auditLogService.record({
      actorId: decidingAdminId,
      action: 'APPROVAL_REQUEST_APPROVED_AND_EXECUTED',
      entity: 'ApprovalRequest',
      entityId: request.id.toString(),
      after: {
        action: request.action,
        requestedBy: request.requestedBy,
        decidedBy: decidingAdminId,
        executionResult,
      },
      ip,
      userAgent,
    });

    request.resultAuditRef = auditLog.id.toString();
    await request.save();

    this.logger.log(
      `Approval request ${id} (${request.action}) executed by checker ${decidingAdminName}`,
    );

    return {
      success: true,
      message: `Action ${request.action} successfully approved and executed.`,
      auditRef: auditLog.id.toString(),
      result: executionResult,
    };
  }

  async reject(
    id: string,
    dto: RejectApprovalRequestDto,
    decidingAdminId: string,
    decidingAdminName: string,
    ip?: string,
    userAgent?: string,
  ) {
    const request = await this.approvalModel.findById(id);
    if (!request) {
      throw new NotFoundException('Approval request not found');
    }

    if (request.status !== ApprovalStatus.PENDING) {
      throw new BadRequestException(`Approval request is already in status ${request.status}`);
    }

    if (String(request.requestedBy) === String(decidingAdminId)) {
      throw new ForbiddenException({
        code: 'SELF_REJECTION_FORBIDDEN',
        message: 'Dual-control violation: You cannot reject your own approval request.',
      });
    }

    request.status = ApprovalStatus.REJECTED;
    request.decidedBy = new Types.ObjectId(decidingAdminId);
    request.decidedByName = decidingAdminName;
    request.decidedAt = new Date();

    await request.save();

    await this.auditLogService.record({
      actorId: decidingAdminId,
      action: 'APPROVAL_REQUEST_REJECTED',
      entity: 'ApprovalRequest',
      entityId: request.id.toString(),
      after: {
        action: request.action,
        rejectionReason: dto.reason,
        requestedBy: request.requestedBy,
        decidedBy: decidingAdminId,
      },
      ip,
      userAgent,
    });

    this.logger.log(`Approval request ${id} rejected by ${decidingAdminName}`);

    return {
      success: true,
      message: 'Approval request has been rejected.',
      status: ApprovalStatus.REJECTED,
    };
  }
}
