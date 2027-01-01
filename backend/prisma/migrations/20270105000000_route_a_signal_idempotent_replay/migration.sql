-- Route A Sprint 9B rehearsal bugfix: persist idempotentReplay ACK flag on RouteASignalOutbox.
-- Additive migration; no existing column/table dropped or renamed.

ALTER TABLE "RouteASignalOutbox"
  ADD COLUMN IF NOT EXISTS "idempotentReplay" BOOLEAN NOT NULL DEFAULT false;
