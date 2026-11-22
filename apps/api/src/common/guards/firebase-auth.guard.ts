import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { FirebaseAdminService, VerifiedFirebaseUser } from '../../firebase/firebase.module';
import { UserRepository } from '../../modules/users/repositories/user.repository';
import { UserCacheService } from '../../modules/users/services/user-cache.service';
import { UserStatus } from '@turfhub/shared';

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();

    // 1. Optional App Check verification
    const enforceAppCheck = this.config.get<boolean>('APP_CHECK_ENFORCE');
    if (enforceAppCheck) {
      const appCheckToken = request.headers['x-firebase-appcheck'];
      if (!appCheckToken) {
        throw new ForbiddenException({
          code: 'APP_CHECK_MISSING',
          message: 'Firebase App Check token required',
        });
      }
      try {
        await this.firebaseAdmin.verifyAppCheckToken(appCheckToken as string);
      } catch {
        throw new ForbiddenException({
          code: 'APP_CHECK_INVALID',
          message: 'Invalid Firebase App Check token',
        });
      }
    }

    // 2. Extract Bearer token
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Missing or malformed Authorization Bearer header',
      });
    }

    const idToken = authHeader.split('Bearer ')[1]?.trim();
    if (!idToken) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Bearer token string cannot be empty',
      });
    }

    // 3. Verify Firebase ID Token
    const checkRevoked = this.config.get<boolean>('FIREBASE_CHECK_REVOKED') || false;
    let decoded: VerifiedFirebaseUser;
    try {
      decoded = await this.firebaseAdmin.verifyIdToken(idToken, checkRevoked);
    } catch (err: any) {
      const errMsg = err?.message || '';
      if (errMsg.includes('revoked') || err?.code === 'auth/id-token-revoked') {
        throw new UnauthorizedException({
          code: 'AUTH_TOKEN_REVOKED',
          message: 'Authentication token has been revoked. Please sign in again.',
        });
      }
      if (errMsg.includes('expired') || err?.code === 'auth/id-token-expired') {
        throw new UnauthorizedException({
          code: 'AUTH_TOKEN_EXPIRED',
          message: 'Authentication token has expired.',
        });
      }
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_INVALID',
        message: 'Invalid authentication token.',
      });
    }

    // Attach verified firebase claims on request
    request.firebaseUser = decoded;

    // 4. Check User in Cache / Database
    const cached = await this.userCache.get(decoded.uid);
    let user = cached;

    if (!user) {
      const dbUser = await this.userRepo.findByFirebaseUid(decoded.uid);
      if (dbUser) {
        user = {
          userId: dbUser.id.toString(),
          firebaseUid: dbUser.firebaseUid,
          phone: dbUser.phone,
          email: dbUser.email,
          name: dbUser.name,
          avatarUrl: dbUser.avatarUrl,
          roles: dbUser.roles,
          memberships: (dbUser.memberships || []).map(m => ({
            tenantId: m.tenantId.toString(),
            role: m.role,
          })),
          status: dbUser.status,
          deletedAt: dbUser.deletedAt ? dbUser.deletedAt.toISOString() : null,
          phoneVerified: Boolean(dbUser.phone || decoded.phone_number),
        };
        await this.userCache.set(decoded.uid, user);
      }
    }

    // Allow registration flow on POST /v1/auth/session even if not yet in Mongo
    const path = request.originalUrl || request.url;
    const isSessionEndpoint = path.includes('/auth/session') && request.method === 'POST';

    if (!user) {
      if (isSessionEndpoint) {
        return true;
      }
      throw new UnauthorizedException({
        code: 'USER_NOT_REGISTERED',
        message: 'User profile does not exist. Call POST /v1/auth/session to initialize.',
      });
    }

    // 5. Account Status checks
    if (user.status === UserStatus.BLOCKED) {
      throw new ForbiddenException({
        code: 'USER_BLOCKED',
        message: 'Your account has been suspended. Please contact support.',
      });
    }

    if (user.deletedAt) {
      throw new ForbiddenException({
        code: 'USER_DEACTIVATED',
        message: 'Your account has been deactivated.',
      });
    }

    // 6. Attach authenticated user context
    request.user = {
      userId: user.userId,
      firebaseUid: user.firebaseUid,
      phone: user.phone || decoded.phone_number,
      email: user.email || decoded.email,
      name: user.name,
      roles: user.roles,
      memberships: user.memberships,
      phoneVerified: Boolean(user.phone || decoded.phone_number),
    };

    return true;
  }
}
