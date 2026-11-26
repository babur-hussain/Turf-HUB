import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRepository } from '../../users/repositories/user.repository';
import { UserCacheService } from '../../users/services/user-cache.service';
import { FirebaseAdminService } from '../../../firebase/firebase.module';
import { AuditLogService } from './audit-log.service';
import { ListUsersQueryDto } from '../dto/list-users-query.dto';
import { UserRole, UserStatus } from '@turfhub/shared';
import { UserDocument } from '../../users/schemas/user.schema';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly auditLog: AuditLogService,
  ) {}

  async listUsers(query: ListUsersQueryDto) {
    const { items, total } = await this.userRepo.findAllPaginated(query);
    return {
      items: items.map((user: UserDocument) => ({
        id: user.id.toString(),
        firebaseUid: user.firebaseUid,
        name: user.name,
        phone: user.phone,
        email: user.email,
        roles: user.roles,
        memberships: user.memberships,
        status: user.status,
        phoneVerified: Boolean(user.phone),
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async blockUser(
    adminId: string,
    targetUserId: string,
    reason: string,
    ip?: string,
    userAgent?: string,
  ) {
    const user = await this.userRepo.findById(targetUserId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Target user not found',
      });
    }

    if (user.roles.includes(UserRole.ADMIN)) {
      throw new BadRequestException({
        code: 'CANNOT_BLOCK_ADMIN',
        message: 'Admin users cannot be blocked through this endpoint',
      });
    }

    const beforeStatus = user.status;
    await this.userRepo.updateStatus(targetUserId, UserStatus.BLOCKED);

    // Revoke Firebase tokens
    await this.firebaseAdmin.revokeRefreshTokens(user.firebaseUid);

    // Invalidate Redis cache
    await this.userCache.invalidate(user.firebaseUid);

    // Record audit log
    await this.auditLog.record({
      actorId: adminId,
      action: 'USER_BLOCKED',
      entity: 'User',
      entityId: targetUserId,
      before: { status: beforeStatus },
      after: { status: UserStatus.BLOCKED, reason },
      ip,
      userAgent,
    });

    return {
      success: true,
      message: `User ${user.name} has been suspended and all active sessions revoked.`,
    };
  }

  async unblockUser(
    adminId: string,
    targetUserId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const user = await this.userRepo.findById(targetUserId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Target user not found',
      });
    }

    const beforeStatus = user.status;
    await this.userRepo.updateStatus(targetUserId, UserStatus.ACTIVE);

    // Invalidate Redis cache
    await this.userCache.invalidate(user.firebaseUid);

    // Record audit log
    await this.auditLog.record({
      actorId: adminId,
      action: 'USER_UNBLOCKED',
      entity: 'User',
      entityId: targetUserId,
      before: { status: beforeStatus },
      after: { status: UserStatus.ACTIVE },
      ip,
      userAgent,
    });

    return {
      success: true,
      message: `User ${user.name} has been restored to active status.`,
    };
  }

  async updateUserRole(
    adminId: string,
    targetUserId: string,
    role: UserRole,
    reason?: string,
    ip?: string,
    userAgent?: string,
  ) {
    const user = await this.userRepo.findById(targetUserId);
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'Target user not found',
      });
    }

    const beforeRoles = [...user.roles];
    const rolesSet = new Set(user.roles);
    if (role === UserRole.ADMIN) {
      rolesSet.add(UserRole.ADMIN);
    } else {
      rolesSet.delete(UserRole.ADMIN);
      if (rolesSet.size === 0) {
        rolesSet.add(UserRole.PLAYER);
      }
    }
    const newRoles = Array.from(rolesSet);

    await this.userRepo.updateRoles(targetUserId, newRoles);
    await this.userCache.invalidate(user.firebaseUid);

    await this.auditLog.record({
      actorId: adminId,
      action: 'USER_ROLE_MODIFIED',
      entity: 'User',
      entityId: targetUserId,
      before: { roles: beforeRoles },
      after: { roles: newRoles, reason },
      ip,
      userAgent,
    });

    return {
      success: true,
      roles: newRoles,
      message: `User ${user.name} roles updated successfully.`,
    };
  }
}
