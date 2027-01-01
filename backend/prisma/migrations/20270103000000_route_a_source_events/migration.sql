-- Route A alignment (Sprint 4) - normalized external source intake ledger.
-- Additive migration: no existing table/column is dropped or renamed.

CREATE TABLE IF NOT EXISTS "RouteASourceEvent" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "sourceType" TEXT,
    "eventKey" TEXT NOT NULL,
    "externalStrategyId" TEXT,
    "externalTradeReferenceId" TEXT,
    "externalSignalId" TEXT,
    "direction" TEXT,
    "instrument" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "reasonCode" TEXT,
    "reasonMessage" TEXT,
    "strategyId" TEXT,
    "signalId" TEXT,
    "outboxId" TEXT,
    "payload" JSONB,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RouteASourceEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RouteASourceEvent_sourceId_eventKey_key" ON "RouteASourceEvent"("sourceId", "eventKey");
CREATE INDEX IF NOT EXISTS "RouteASourceEvent_sourceId_createdAt_idx" ON "RouteASourceEvent"("sourceId", "createdAt");
CREATE INDEX IF NOT EXISTS "RouteASourceEvent_status_idx" ON "RouteASourceEvent"("status");
CREATE INDEX IF NOT EXISTS "RouteASourceEvent_strategyId_idx" ON "RouteASourceEvent"("strategyId");
