-- DropIndex
DROP INDEX "StrategyTestReport_runId_format_key";

-- CreateIndex
CREATE UNIQUE INDEX "StrategyTestReport_runId_format_version_key" ON "StrategyTestReport"("runId", "format", "version");

