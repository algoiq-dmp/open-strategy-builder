-- Route A Sprint 9B rehearsal bugfix: persist lastErrorCode on RouteASignalOutbox and RouteAStrategyMapping.
-- Additive migration; no existing column/table dropped or renamed.

ALTER TABLE "RouteASignalOutbox"
  ADD COLUMN IF NOT EXISTS "lastErrorCode" TEXT;

ALTER TABLE "RouteAStrategyMapping"
  ADD COLUMN IF NOT EXISTS "lastErrorCode" TEXT;
