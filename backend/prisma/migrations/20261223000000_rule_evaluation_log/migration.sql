-- CreateTable
CREATE TABLE "StrategyEvaluationLog" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "strategyName" TEXT,
    "strategyVersion" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'OBSERVE_ONLY',
    "verdict" TEXT NOT NULL,
    "entryMatched" BOOLEAN,
    "stopTriggered" BOOLEAN,
    "exitTriggered" BOOLEAN,
    "observation" JSONB NOT NULL,
    "metrics" JSONB,
    "trace" JSONB,
    "missingInputs" JSONB,
    "summary" TEXT,
    "source" TEXT NOT NULL DEFAULT 'API',
    "asOf" TIMESTAMP(3),
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "StrategyEvaluationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StrategyEvaluationLog_strategyId_evaluatedAt_idx" ON "StrategyEvaluationLog"("strategyId", "evaluatedAt");

-- CreateIndex
CREATE INDEX "StrategyEvaluationLog_verdict_idx" ON "StrategyEvaluationLog"("verdict");

-- AddForeignKey
ALTER TABLE "StrategyEvaluationLog" ADD CONSTRAINT "StrategyEvaluationLog_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
