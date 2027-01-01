-- Route A alignment (Sprint 5) - return-flow callback ledger + read-only signal feedback fields.
-- Additive migration: no existing table/column is dropped or renamed.

ALTER TABLE "RouteASignalOutbox"
  ADD COLUMN IF NOT EXISTS "lastReturnSequence" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "latestReturnStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "latestReturnAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "returnFeedback" JSONB;

CREATE TABLE IF NOT EXISTS "RouteAReturnEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "occurredAtUtc" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correlationId" TEXT,
    "signalId" TEXT NOT NULL,
    "signalOutboxId" TEXT,
    "routeARequestId" TEXT,
    "externalStrategyId" TEXT,
    "canonicalStrategyId" TEXT,
    "ownerSubLogin" TEXT,
    "sourceId" TEXT,
    "clientOrderId" TEXT,
    "vegaOrderId" TEXT,
    "tradeId" TEXT,
    "status" TEXT,
    "filledQuantity" DOUBLE PRECISION,
    "averagePrice" DOUBLE PRECISION,
    "reasonCode" TEXT,
    "reasonMessage" TEXT,
    "position" JSONB,
    "sanitizedPayload" JSONB NOT NULL,
    "processingStatus" TEXT NOT NULL DEFAULT 'APPLIED',
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RouteAReturnEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RouteAReturnEvent_eventId_key" ON "RouteAReturnEvent"("eventId");
CREATE INDEX IF NOT EXISTS "RouteAReturnEvent_signalId_sequence_idx" ON "RouteAReturnEvent"("signalId", "sequence");
CREATE INDEX IF NOT EXISTS "RouteAReturnEvent_signalId_clientOrderId_idx" ON "RouteAReturnEvent"("signalId", "clientOrderId");
CREATE INDEX IF NOT EXISTS "RouteAReturnEvent_clientOrderId_idx" ON "RouteAReturnEvent"("clientOrderId");
CREATE INDEX IF NOT EXISTS "RouteAReturnEvent_processingStatus_idx" ON "RouteAReturnEvent"("processingStatus");
CREATE INDEX IF NOT EXISTS "RouteAReturnEvent_receivedAt_idx" ON "RouteAReturnEvent"("receivedAt");
