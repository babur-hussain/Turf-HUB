import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Post,
  Query,
  Headers,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AdminUsersService } from './services/admin-users.service';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { BlockUserDto } from './dto/block-user.dto';
import { UserRole } from '@turfhub/shared';

export class UpdateUserRoleDto {
  @IsEnum(UserRole)
  role!: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@ApiTags('admin')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'List all users (Admin only)' })
  @ApiResponse({ status: 200, description: 'Paginated user list' })
  async listUsers(@Query() query: ListUsersQueryDto) {
    return this.adminUsersService.listUsers(query);
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Block/suspend user (Admin only)',
    description:
      'Sets user status to BLOCKED, revokes Firebase refresh tokens immediately, invalidates cache, and writes audit log.',
  })
  @ApiResponse({ status: 200, description: 'User blocked' })
  async blockUser(
    @CurrentUser('userId') adminId: string,
    @Param('id') targetUserId: string,
    @Body() dto: BlockUserDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminUsersService.blockUser(
      adminId,
      targetUserId,
      dto.reason,
      ip,
      userAgent,
    );
  }

  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Unblock user (Admin only)',
    description: 'Restores user status to ACTIVE, invalidates cache, and writes audit log.',
  })
  @ApiResponse({ status: 200, description: 'User unblocked' })
  async unblockUser(
    @CurrentUser('userId') adminId: string,
    @Param('id') targetUserId: string,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminUsersService.unblockUser(adminId, targetUserId, ip, userAgent);
  }

  @Post(':id/role')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Modify user RBAC role (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Role modified' })
  async updateRole(
    @CurrentUser('userId') adminId: string,
    @Param('id') targetUserId: string,
    @Body() body: UpdateUserRoleDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.adminUsersService.updateUserRole(
      adminId,
      targetUserId,
      body.role,
      body.reason,
      ip,
      userAgent,
    );
  }
}
