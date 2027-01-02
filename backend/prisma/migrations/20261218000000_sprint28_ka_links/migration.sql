-- CreateTable
CREATE TABLE "KuberAlphaStrategyLink" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "kuberAlphaStrategyId" INTEGER NOT NULL,
    "kuberAlphaMasterId" TEXT,
    "kuberAlphaRuntimeId" TEXT,
    "notes" TEXT,
    "linkedById" TEXT,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KuberAlphaStrategyLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KuberAlphaStrategyLink_instanceId_key" ON "KuberAlphaStrategyLink"("instanceId");

-- CreateIndex
CREATE UNIQUE INDEX "KuberAlphaStrategyLink_kuberAlphaStrategyId_key" ON "KuberAlphaStrategyLink"("kuberAlphaStrategyId");

-- CreateIndex
CREATE INDEX "KuberAlphaStrategyLink_kuberAlphaStrategyId_idx" ON "KuberAlphaStrategyLink"("kuberAlphaStrategyId");

-- AddForeignKey
ALTER TABLE "KuberAlphaStrategyLink" ADD CONSTRAINT "KuberAlphaStrategyLink_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "StrategyInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KuberAlphaStrategyLink" ADD CONSTRAINT "KuberAlphaStrategyLink_linkedById_fkey" FOREIGN KEY ("linkedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
