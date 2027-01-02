-- Route A alignment (Sprint 2) - Route A signal request outbox.
-- Additive migration: no existing table/column is dropped or renamed.

CREATE TABLE IF NOT EXISTS "RouteASignalOutbox" (
    "id" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "correlationId" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "canonicalStrategyId" TEXT NOT NULL,
    "externalStrategyVersion" TEXT NOT NULL,
    "configVersion" INTEGER NOT NULL,
    "ownerSubLogin" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "signalType" TEXT NOT NULL,
    "requestPayload" JSONB NOT NULL,
    "requestHash" TEXT NOT NULL,
    "payloadBytes" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "routeARequestId" TEXT,
    "mainStatus" TEXT,
    "reasonCode" TEXT,
    "reasonMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "latestStatus" TEXT,
    "latestStatusAt" TIMESTAMP(3),
    "filledQuantity" DOUBLE PRECISION,
    "averagePrice" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RouteASignalOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RouteASignalOutbox_signalId_key" ON "RouteASignalOutbox"("signalId");
CREATE UNIQUE INDEX IF NOT EXISTS "RouteASignalOutbox_idempotencyKey_key" ON "RouteASignalOutbox"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "RouteASignalOutbox_strategyId_createdAt_idx" ON "RouteASignalOutbox"("strategyId", "createdAt");
CREATE INDEX IF NOT EXISTS "RouteASignalOutbox_status_nextAttemptAt_idx" ON "RouteASignalOutbox"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "RouteASignalOutbox_sourceId_idx" ON "RouteASignalOutbox"("sourceId");
CREATE INDEX IF NOT EXISTS "RouteASignalOutbox_createdAt_idx" ON "RouteASignalOutbox"("createdAt");

ALTER TABLE "RouteASignalOutbox"
    ADD CONSTRAINT "RouteASignalOutbox_strategyId_fkey"
    FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
