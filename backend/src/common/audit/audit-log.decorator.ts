import { SetMetadata } from '@nestjs/common';

export const AUDIT_LOG_KEY = 'audit_log';

export interface AuditLogConfig {
  action: string;
  entity: string;
}

export const AuditLog = (config: AuditLogConfig) => SetMetadata(AUDIT_LOG_KEY, config);
