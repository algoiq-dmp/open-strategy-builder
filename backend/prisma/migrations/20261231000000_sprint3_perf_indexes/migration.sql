-- Sprint 3 read-path performance indexes.
CREATE INDEX IF NOT EXISTS "AuditLog_strategyId_timestamp_idx" ON "AuditLog"("strategyId", "timestamp");
CREATE INDEX IF NOT EXISTS "AuditLog_userId_timestamp_idx" ON "AuditLog"("userId", "timestamp");
CREATE INDEX IF NOT EXISTS "StrategyRuleTemplate_baseStrategyId_configVersion_idx" ON "StrategyRuleTemplate"("baseStrategyId", "configVersion");
