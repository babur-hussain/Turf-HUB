import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { FirebaseAdminService, VerifiedFirebaseUser } from '../../firebase/firebase.module';
import { UserRepository } from '../../modules/users/repositories/user.repository';
import { UserCacheService } from '../../modules/users/services/user-cache.service';
import { UserRole, UserStatus } from '@turfhub/shared';
import { isConfiguredAdminEmail } from '../utils/admin-email.util';

@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  private readonly logger = new Logger(FirebaseAuthGuard.name);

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

    // 2. Extract Bearer token (allow ?token= strictly on SSE stream endpoints only)
    const authHeader = request.headers.authorization;
    const rawPath = (request.originalUrl || request.url || '').split('?')[0] || '';
    const isSseEndpoint =
      rawPath.endsWith('/sse') || rawPath.includes('/sse/') || rawPath.includes('/stream');
    let idToken: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      idToken = authHeader.split('Bearer ')[1]?.trim();
    } else if (isSseEndpoint && typeof request.query?.token === 'string') {
      idToken = request.query.token.trim();
    }

    if (!idToken) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Missing or malformed Authorization Bearer header',
      });
    }

    // 3. Verify Firebase ID Token
    const checkRevoked = this.config.get<boolean>('FIREBASE_CHECK_REVOKED') || false;
    let decoded: VerifiedFirebaseUser;
    try {
      decoded = await this.firebaseAdmin.verifyIdToken(idToken, checkRevoked);
    } catch (err: any) {
      this.logger.warn(
        `Firebase ID token verification failed: ${err?.message} (prefix: ${idToken ? idToken.slice(0, 15) : 'empty'})`,
      );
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

    const isDevOrMock =
      this.config.get('NODE_ENV') !== 'production' && process.env.NODE_ENV !== 'production';

    // 4. Check User in Cache / Database
    const cached = await this.userCache.get(decoded.uid);
    let user = cached;

    if (!user) {
      let dbUser = await this.userRepo.findByFirebaseUid(decoded.uid);

      if (!dbUser && decoded.phone_number) {
        dbUser = await this.userRepo.findByPhone(decoded.phone_number);
        if (dbUser) {
          dbUser.firebaseUid = decoded.uid;
          await dbUser.save();
        }
      }

      if (!dbUser && decoded.email) {
        const existingByEmail = await this.userRepo.findByEmail(decoded.email);
        if (existingByEmail) {
          if (decoded.email_verified !== true || existingByEmail.emailVerified === false) {
            throw new ForbiddenException({
              code: 'EMAIL_VERIFICATION_REQUIRED',
              message: 'Please verify your email address before linking this account.',
            });
          }
          dbUser = existingByEmail;
          dbUser.firebaseUid = decoded.uid;
          await dbUser.save();
        }
      }

      // Auto-provision user record if not yet in Mongo (e.g. initial login, race condition, or dev mode)
      if (!dbUser) {
        try {
          const { user: createdUser } = await this.userRepo.upsertFirebaseUser({
            firebaseUid: decoded.uid,
            phone: decoded.phone_number,
            email: decoded.email_verified === true ? decoded.email : undefined,
            emailVerified: decoded.email_verified === true,
            name: decoded.name || 'TurfHub Player',
            avatarUrl: decoded.picture,
          });
          dbUser = createdUser;
          if (
            isDevOrMock &&
            decoded.uid === 'usr_admin_mock_01' &&
            dbUser &&
            !dbUser.roles.includes(UserRole.ADMIN)
          ) {
            dbUser.roles = [UserRole.PLAYER, UserRole.ADMIN];
            await this.userRepo.updateRoles((dbUser._id || dbUser.id).toString(), dbUser.roles);
          }
        } catch (err: any) {
          this.logger.warn(`Failed to auto-provision user: ${err?.message}`);
          dbUser = await this.userRepo.findByFirebaseUid(decoded.uid);
          if (!dbUser && decoded.phone_number) {
            dbUser = await this.userRepo.findByPhone(decoded.phone_number);
          }
          if (!dbUser && decoded.email && decoded.email_verified === true) {
            dbUser = await this.userRepo.findByEmail(decoded.email);
          }
        }
      }

      if (dbUser) {
        user = {
          userId: (dbUser._id || dbUser.id).toString(),
          firebaseUid: dbUser.firebaseUid,
          phone: dbUser.phone,
          email: dbUser.email,
          name: dbUser.name,
          avatarUrl: dbUser.avatarUrl,
          roles: Array.from(new Set([UserRole.PLAYER, ...(dbUser.roles || [])])),
          memberships: (dbUser.memberships || []).map(m => ({
            tenantId: (m.tenantId?._id || m.tenantId).toString(),
            role: m.role,
            venueIds: (m.venueIds || []).map(v => v.toString()),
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

    // Ensure configured administrator emails (and dev mock admin) retain ADMIN role
    const emailVerified = Boolean(decoded.email_verified) || isDevOrMock;
    const shouldPromoteAdmin =
      isConfiguredAdminEmail(
        this.config.get<string>('ADMIN_EMAILS'),
        decoded.email || user.email,
        emailVerified,
      ) ||
      (isDevOrMock && decoded.uid === 'usr_admin_mock_01');
    if (shouldPromoteAdmin && !user.roles.includes(UserRole.ADMIN)) {
      const promotedRoles = Array.from(new Set([...(user.roles || []), UserRole.ADMIN]));
      user = { ...user, roles: promotedRoles };
      if (typeof this.userRepo?.updateRoles === 'function') {
        await this.userRepo.updateRoles(user.userId, promotedRoles);
      }
      await this.userCache.set(decoded.uid, user);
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
