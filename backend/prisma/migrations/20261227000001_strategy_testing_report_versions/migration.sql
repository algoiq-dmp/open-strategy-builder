-- StrategyTestReport already carries the `version` column from
-- 20261227000000_strategy_testing_framework. This migration originally
-- introduced versioned report rows; the uniqueness change that makes
-- (runId, format, version) unique is applied in
-- 20261227000002_strategy_testing_report_version_key.
--
-- It is retained in the applied migration history as an idempotent guard that
-- the version-aware lookup index exists on databases restored from older
-- backups. No data is modified.
CREATE INDEX IF NOT EXISTS "StrategyTestReport_strategyId_format_version_idx"
  ON "StrategyTestReport"("strategyId", "format", "version");
