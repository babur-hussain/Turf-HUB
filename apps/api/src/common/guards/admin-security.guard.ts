import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AdminSecurityGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const path: string = (req.path || '').split('?')[0];

    // Apply to /admin*, /dev/*, and /health/deep administrative endpoints
    const isAdminRoute =
      path.startsWith('/v1/admin') ||
      path.startsWith('/admin') ||
      path.startsWith('/v1/dev') ||
      path.startsWith('/dev') ||
      path === '/v1/health/deep' ||
      path === '/health/deep';

    if (!isAdminRoute) {
      return true;
    }

    // 1. IP Whitelist check (uses Express trust-proxy-resolved req.ip only — never raw spoofable header)
    const allowedIpsStr = this.config.get<string>('ADMIN_ALLOWED_IPS');
    if (allowedIpsStr && allowedIpsStr.trim()) {
      const allowedIps = allowedIpsStr.split(',').map(ip => ip.trim());
      const clientIp = req.ip || req.socket?.remoteAddress || '';

      const isAllowed = allowedIps.some(allowed => {
        if (allowed === clientIp) return true;
        if (allowed === '127.0.0.1' && (clientIp === '::1' || clientIp === '::ffff:127.0.0.1')) {
          return true;
        }
        return false;
      });

      if (!isAllowed) {
        throw new ForbiddenException({
          code: 'ADMIN_IP_RESTRICTED',
          message: `IP address "${clientIp}" is not permitted to access admin endpoints`,
        });
      }
    }

    // 2. Extra header check
    const requiredHeaderSecret = this.config.get<string>('ADMIN_SECRET_HEADER');
    if (requiredHeaderSecret && requiredHeaderSecret.trim()) {
      const headerVal = req.headers['x-admin-secret'];
      if (headerVal !== requiredHeaderSecret) {
        throw new ForbiddenException({
          code: 'ADMIN_HEADER_MISSING_OR_INVALID',
          message: 'Invalid or missing X-Admin-Secret header',
        });
      }
    }

    // 3. MFA Token check
    const requireMfa = this.config.get<boolean>('ADMIN_REQUIRE_MFA');
    if (requireMfa) {
      const user = req.user;
      const firebaseUser = req.firebaseUser;
      const hasMfa =
        firebaseUser?.sign_in_second_factor ||
        firebaseUser?.firebase?.sign_in_second_factor ||
        user?.firebaseUser?.sign_in_second_factor ||
        user?.claims?.sign_in_second_factor ||
        user?.firebaseUser?.firebase?.sign_in_second_factor ||
        user?.mfaVerified;

      if (!hasMfa) {
        throw new ForbiddenException({
          code: 'MFA_REQUIRED',
          message: 'Multi-factor authentication (MFA) claim is required to access admin resources',
        });
      }
    }

    return true;
  }
}
