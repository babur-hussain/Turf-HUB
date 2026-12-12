import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditLogService } from '../../modules/admin/services/audit-log.service';

@Injectable()
export class AdminAuditLogInterceptor implements NestInterceptor {
  constructor(
    @Optional() private readonly auditLogService?: AuditLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const isAdminRoute = req.path && req.path.includes('/admin');

    if (!isMutation || !isAdminRoute || !this.auditLogService) {
      return next.handle();
    }

    return next.handle().pipe(
      tap({
        next: () => {
          try {
            const actorId =
              req.user?.userId ||
              req.user?.id ||
              req.user?.firebaseUid ||
              req.user?.uid ||
              'system';
            const tenantId = req.params?.tenantId || req.body?.tenantId || req.query?.tenantId;
            const entityId = req.params?.id || req.params?.userId || req.params?.tenantId || 'root';

            this.auditLogService?.record({
              actorId,
              tenantId,
              action: `ADMIN_${req.method}_${req.route?.path || req.path}`,
              entity: 'AdminResource',
              entityId: String(entityId),
              before: undefined,
              after: {
                query: req.query,
                body: req.body,
                status: 'SUCCESS',
              },
              ip: req.ip || (req.headers['x-forwarded-for'] as string),
              userAgent: req.headers['user-agent'],
            }).catch(() => {
              // Non-blocking catch to ensure audit log write never breaks client response
            });
          } catch {
            // Fail safe
          }
        },
      }),
    );
  }
}
