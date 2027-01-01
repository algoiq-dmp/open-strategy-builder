-- Preserve audit history when a strategy is deleted (was ON DELETE CASCADE).
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_strategyId_fkey";
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Prevent duplicate version numbers per strategy.
CREATE UNIQUE INDEX IF NOT EXISTS "StrategyVersion_strategyId_version_key" ON "StrategyVersion"("strategyId", "version");
-- CompiledExecution: configId unique + ownership for deletion checks.
ALTER TABLE "CompiledExecution" ADD COLUMN IF NOT EXISTS "createdById" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "CompiledExecution_configId_key" ON "CompiledExecution"("configId");
