import { Body, Controller, HttpCode, HttpStatus, Ip, Post, Req, Headers } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService, UserSessionProfile } from './auth.service';
import { LogoutDto } from './dto/logout.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('auth')
@ApiBearerAuth('firebase-auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('session')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Initialize or update session from Firebase ID Token',
    description:
      'Called by clients right after Firebase phone/social login. Idempotently creates or updates the user profile and returns platform roles and memberships.',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile retrieved or initialized successfully',
  })
  async createSession(@Req() req: any): Promise<UserSessionProfile> {
    const firebaseUser = req.firebaseUser;
    return this.authService.createOrUpdateSession(firebaseUser);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary: 'Logout user session',
    description:
      'Removes provided FCM token. If allDevices is true, revokes all Firebase refresh tokens.',
  })
  @ApiResponse({
    status: 200,
    description: 'Logged out successfully',
  })
  async logout(
    @CurrentUser() user: any,
    @Body() dto: LogoutDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.logout(user, dto, ip, userAgent);
  }
}
