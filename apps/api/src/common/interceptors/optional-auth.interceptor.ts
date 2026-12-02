import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { FirebaseAdminService } from '../../firebase/firebase.module';
import { UserRepository } from '../../modules/users/repositories/user.repository';
import { UserCacheService } from '../../modules/users/services/user-cache.service';

@Injectable()
export class OptionalAuthInterceptor implements NestInterceptor {
  constructor(
    private readonly firebaseAdmin: FirebaseAdminService,
    private readonly userRepo: UserRepository,
    private readonly userCache: UserCacheService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.split('Bearer ')[1]?.trim();
      if (idToken) {
        try {
          const decoded = await this.firebaseAdmin.verifyIdToken(idToken, false);
          request.firebaseUser = decoded;

          let user = await this.userCache.get(decoded.uid);
          if (!user) {
            const dbUser = await this.userRepo.findByFirebaseUid(decoded.uid);
            if (dbUser && dbUser.status === 'ACTIVE' && !dbUser.deletedAt) {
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
                  venueIds: (m.venueIds || []).map(v => v.toString()),
                })),
                phoneVerified: Boolean(dbUser.phone || decoded.phone_number),
                deletedAt: null,
                status: dbUser.status,
              };
              await this.userCache.set(decoded.uid, user);
            }
          }

          if (user && user.status === 'ACTIVE') {
            request.user = user;
          }
        } catch {
          // Optional auth: ignore token errors silently for public endpoints
        }
      }
    }

    return next.handle();
  }
}
