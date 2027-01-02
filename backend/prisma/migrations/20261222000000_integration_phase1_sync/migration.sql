-- Integration Phase 1: Strategy Factory -> Kuber Alpha ControlPlane sync tables.
-- Additive only; no existing table/column is changed.

-- CreateTable
CREATE TABLE "StrategySyncOutbox" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "definitionVersion" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "eventType" TEXT NOT NULL DEFAULT 'STRATEGY_SAVED',
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "lastErrorCode" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategySyncOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyImportLink" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "kuberAlphaStrategyId" TEXT,
    "kuberAlphaVersion" TEXT,
    "kuberAlphaMasterId" TEXT,
    "importId" TEXT,
    "lastSnapshotHash" TEXT,
    "lastImportStatus" TEXT,
    "lastImportedVersion" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyImportLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StrategySyncOutbox_strategyId_snapshotHash_eventType_key" ON "StrategySyncOutbox"("strategyId", "snapshotHash", "eventType");

-- CreateIndex
CREATE INDEX "StrategySyncOutbox_strategyId_createdAt_idx" ON "StrategySyncOutbox"("strategyId", "createdAt");

-- CreateIndex
CREATE INDEX "StrategySyncOutbox_status_nextAttemptAt_idx" ON "StrategySyncOutbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyImportLink_strategyId_key" ON "StrategyImportLink"("strategyId");

-- CreateIndex
CREATE INDEX "StrategyImportLink_kuberAlphaStrategyId_idx" ON "StrategyImportLink"("kuberAlphaStrategyId");

-- CreateIndex
CREATE INDEX "StrategyImportLink_lastImportStatus_idx" ON "StrategyImportLink"("lastImportStatus");

-- AddForeignKey
ALTER TABLE "StrategySyncOutbox" ADD CONSTRAINT "StrategySyncOutbox_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyImportLink" ADD CONSTRAINT "StrategyImportLink_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
