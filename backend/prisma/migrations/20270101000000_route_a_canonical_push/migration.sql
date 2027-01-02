-- Route A alignment (Sprint 1) - canonical Strategy Push (S6) mapping + outbox.
-- Additive migration: no existing table/column is dropped or renamed.

CREATE TABLE IF NOT EXISTS "RouteAStrategyMapping" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "ownerSubLogin" TEXT NOT NULL,
    "sourceId" TEXT,
    "canonicalStrategyId" TEXT,
    "configVersion" INTEGER,
    "kuberStrategyStatus" TEXT,
    "mapStatus" TEXT,
    "kuberFingerprint" TEXT,
    "lastApprovalStatus" TEXT,
    "approvalEvidenceRef" TEXT,
    "lastPushedVersion" TEXT,
    "lastPushedSnapshotHash" TEXT,
    "lastStatusAt" TIMESTAMP(3),
    "lastPushAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RouteAStrategyMapping_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RouteAStrategyMapping_strategyId_key" ON "RouteAStrategyMapping"("strategyId");
CREATE UNIQUE INDEX IF NOT EXISTS "RouteAStrategyMapping_externalStrategyId_key" ON "RouteAStrategyMapping"("externalStrategyId");
CREATE UNIQUE INDEX IF NOT EXISTS "RouteAStrategyMapping_canonicalStrategyId_key" ON "RouteAStrategyMapping"("canonicalStrategyId");
CREATE INDEX IF NOT EXISTS "RouteAStrategyMapping_canonicalStrategyId_idx" ON "RouteAStrategyMapping"("canonicalStrategyId");
CREATE INDEX IF NOT EXISTS "RouteAStrategyMapping_ownerSubLogin_idx" ON "RouteAStrategyMapping"("ownerSubLogin");
CREATE INDEX IF NOT EXISTS "RouteAStrategyMapping_sourceId_idx" ON "RouteAStrategyMapping"("sourceId");

CREATE TABLE IF NOT EXISTS "RouteACanonicalPushOutbox" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "operation" TEXT NOT NULL DEFAULT 'POST',
    "definitionVersion" TEXT NOT NULL,
    "definitionSha256" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "ack" TEXT,
    "reasonCode" TEXT,
    "reasonMessage" TEXT,
    "canonicalStrategyId" TEXT,
    "configVersion" INTEGER,
    "idempotentReplay" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "lastErrorCode" TEXT,
    "correlationId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RouteACanonicalPushOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RouteACanonicalPushOutbox_strategyId_definitionSha256_operation_key"
    ON "RouteACanonicalPushOutbox"("strategyId", "definitionSha256", "operation");
CREATE INDEX IF NOT EXISTS "RouteACanonicalPushOutbox_strategyId_createdAt_idx"
    ON "RouteACanonicalPushOutbox"("strategyId", "createdAt");
CREATE INDEX IF NOT EXISTS "RouteACanonicalPushOutbox_status_nextAttemptAt_idx"
    ON "RouteACanonicalPushOutbox"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "RouteACanonicalPushOutbox_externalStrategyId_idx"
    ON "RouteACanonicalPushOutbox"("externalStrategyId");

ALTER TABLE "RouteAStrategyMapping"
    ADD CONSTRAINT "RouteAStrategyMapping_strategyId_fkey"
    FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RouteACanonicalPushOutbox"
    ADD CONSTRAINT "RouteACanonicalPushOutbox_strategyId_fkey"
    FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
