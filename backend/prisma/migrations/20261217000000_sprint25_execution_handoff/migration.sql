-- CreateEnum
CREATE TYPE "ExecutionEventType" AS ENUM ('ORDER_DISPATCHED', 'ORDER_ACKNOWLEDGED', 'ORDER_PARTIALLY_FILLED', 'ORDER_FILLED', 'ORDER_CANCELLED', 'ORDER_REJECTED', 'ORDER_STATUS_UNKNOWN', 'POSITION_SNAPSHOT', 'HEARTBEAT', 'INSTRUCTION_DISPATCHED', 'INSTRUCTION_SKIPPED', 'INSTRUCTION_SENT_UNCONFIRMED');

-- CreateEnum
CREATE TYPE "ExecutionEventOutcome" AS ENUM ('APPLIED', 'RECORDED', 'DUPLICATE', 'IGNORED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InstanceLegStatus" ADD VALUE 'ACTIVE';
ALTER TYPE "InstanceLegStatus" ADD VALUE 'FILLED';
ALTER TYPE "InstanceLegStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "StrategyInstance" ADD COLUMN     "executionStrategySetId" INTEGER;

-- AlterTable
ALTER TABLE "StrategyInstanceLeg" ADD COLUMN     "clientOrderId" TEXT,
ADD COLUMN     "exchangeConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "exchangeOrderId" TEXT,
ADD COLUMN     "instrumentToken" TEXT,
ADD COLUMN     "limitPrice" DECIMAL(18,4),
ADD COLUMN     "orderType" TEXT,
ADD COLUMN     "reasonCode" TEXT;

-- CreateTable
CREATE TABLE "StrategyExecutionEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "instanceId" TEXT,
    "legNumber" INTEGER,
    "type" "ExecutionEventType" NOT NULL,
    "sequence" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'VEGA',
    "outcome" "ExecutionEventOutcome" NOT NULL DEFAULT 'RECORDED',
    "exchangeOrderId" TEXT,
    "filledQty" INTEGER,
    "pendingQty" INTEGER,
    "averagePrice" DECIMAL(18,4),
    "reasonCode" TEXT,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "StrategyExecutionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExecutionSequence" (
    "id" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExecutionSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StrategyExecutionEvent_eventId_key" ON "StrategyExecutionEvent"("eventId");

-- CreateIndex
CREATE INDEX "StrategyExecutionEvent_instanceId_sequence_idx" ON "StrategyExecutionEvent"("instanceId", "sequence");

-- CreateIndex
CREATE INDEX "StrategyExecutionEvent_type_receivedAt_idx" ON "StrategyExecutionEvent"("type", "receivedAt");

-- CreateIndex
CREATE INDEX "StrategyExecutionEvent_receivedAt_idx" ON "StrategyExecutionEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExecutionSequence_scopeKey_key" ON "ExecutionSequence"("scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyInstance_executionStrategySetId_key" ON "StrategyInstance"("executionStrategySetId");

-- CreateIndex
CREATE INDEX "StrategyInstanceLeg_clientOrderId_idx" ON "StrategyInstanceLeg"("clientOrderId");

-- AddForeignKey
ALTER TABLE "StrategyExecutionEvent" ADD CONSTRAINT "StrategyExecutionEvent_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "StrategyInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
