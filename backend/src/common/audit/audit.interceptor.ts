import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditService } from './audit.service';
import { AUDIT_LOG_KEY, AuditLogConfig } from './audit-log.decorator';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const config = this.reflector.get<AuditLogConfig>(
      AUDIT_LOG_KEY,
      context.getHandler(),
    );
    if (!config) return next.handle();

    const req = context.switchToHttp().getRequest();
    const userId = req.user?.sub || 'anonymous';

    return next.handle().pipe(
      tap((result) => {
        const entityId =
          (config.entity === 'leg' ? req.params?.legId : undefined) ??
          req.params?.id ??
          req.params?.sessionId ??
          req.params?.strategyId ??
          req.params?.versionId ??
          result?.id ??
          'unknown';

        // Fire-and-forget must never cause unhandled rejections; AuditService logs failures.
        this.auditService.log({
          action: config.action,
          entity: config.entity,
          entityId: String(entityId),
          userId,
        }).catch(() => {});
      }),
    );
  }
}
