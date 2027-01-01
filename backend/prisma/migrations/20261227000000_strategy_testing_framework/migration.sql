-- CreateTable
CREATE TABLE "StrategyTestingSafetyConfig" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "maxOpenPositions" INTEGER NOT NULL DEFAULT 1,
    "maxEntries" INTEGER NOT NULL DEFAULT 1,
    "maxOrdersPerDay" INTEGER NOT NULL DEFAULT 4,
    "maxQuantity" INTEGER NOT NULL DEFAULT 1,
    "maxLossAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 1,
    "cooldownSeconds" INTEGER NOT NULL DEFAULT 60,
    "entryWindowStart" TEXT NOT NULL DEFAULT '09:20',
    "entryWindowEnd" TEXT NOT NULL DEFAULT '15:00',
    "exitDeadline" TEXT NOT NULL DEFAULT '15:15',
    "reentryRule" JSONB,
    "duplicateProtection" BOOLEAN NOT NULL DEFAULT true,
    "maxDataAgeSeconds" INTEGER NOT NULL DEFAULT 10,
    "maxOrderFrequencyPerMinute" INTEGER NOT NULL DEFAULT 2,
    "circuitBreakerThreshold" INTEGER NOT NULL DEFAULT 3,
    "emergencyStopped" BOOLEAN NOT NULL DEFAULT false,
    "emergencyReason" TEXT,
    "emergencyBy" TEXT,
    "emergencyAt" TIMESTAMP(3),
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyTestingSafetyConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyTestingRun" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "strategyVersion" TEXT NOT NULL,
    "configHash" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'MANUAL',
    "scope" TEXT NOT NULL DEFAULT 'ALL',
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "releaseStatus" TEXT NOT NULL DEFAULT 'TESTING',
    "totalTests" INTEGER NOT NULL DEFAULT 0,
    "passedTests" INTEGER NOT NULL DEFAULT 0,
    "failedTests" INTEGER NOT NULL DEFAULT 0,
    "pendingTests" INTEGER NOT NULL DEFAULT 0,
    "criticalFailures" INTEGER NOT NULL DEFAULT 0,
    "highFailures" INTEGER NOT NULL DEFAULT 0,
    "rawHealthScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "healthScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "criticalSafetyOverride" BOOLEAN NOT NULL DEFAULT false,
    "moduleSummary" JSONB NOT NULL,
    "safetyResult" JSONB NOT NULL,
    "metrics" JSONB NOT NULL,
    "environment" JSONB NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "triggeredBy" TEXT,
    "runnerVersion" TEXT NOT NULL DEFAULT '1.0.0',

    CONSTRAINT "StrategyTestingRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyTestCase" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "testCaseId" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scenario" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "initialState" JSONB,
    "inputData" JSONB,
    "expectedBehavior" TEXT NOT NULL,
    "actualBehavior" TEXT NOT NULL,
    "errorDetails" TEXT,
    "executionLog" JSONB,
    "developer" TEXT NOT NULL DEFAULT 'AI Developer',
    "testedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyTestCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyTestingBug" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "testCaseId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "foundInRunId" TEXT,
    "resolvedInRunId" TEXT,
    "resolutionNotes" TEXT,
    "createdBy" TEXT,
    "resolvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "StrategyTestingBug_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyDailyHealthCheck" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "checkDate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "passedCount" INTEGER NOT NULL,
    "totalCount" INTEGER NOT NULL DEFAULT 20,
    "criticalFailedCount" INTEGER NOT NULL DEFAULT 0,
    "activationAllowed" BOOLEAN NOT NULL DEFAULT false,
    "items" JSONB NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "executedBy" TEXT NOT NULL DEFAULT 'SYSTEM',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyDailyHealthCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyReleaseApproval" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "strategyVersion" TEXT NOT NULL,
    "configHash" TEXT NOT NULL,
    "runId" TEXT,
    "releaseStatus" TEXT NOT NULL DEFAULT 'TESTING',
    "developerSignoffBy" TEXT,
    "developerSignoffAt" TIMESTAMP(3),
    "qaApprovedBy" TEXT,
    "qaApprovedAt" TIMESTAMP(3),
    "paperTradingVerifiedAt" TIMESTAMP(3),
    "paperTradingVerifiedBy" TEXT,
    "releaseApprovedBy" TEXT,
    "releaseApprovedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyReleaseApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyTestReport" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "reportVersion" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "immutable" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "StrategyTestReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StrategyTestingSafetyConfig_strategyId_key" ON "StrategyTestingSafetyConfig"("strategyId");

-- CreateIndex
CREATE INDEX "StrategyTestingRun_strategyId_startedAt_idx" ON "StrategyTestingRun"("strategyId", "startedAt");

-- CreateIndex
CREATE INDEX "StrategyTestingRun_strategyId_releaseStatus_idx" ON "StrategyTestingRun"("strategyId", "releaseStatus");

-- CreateIndex
CREATE INDEX "StrategyTestCase_strategyId_testCaseId_idx" ON "StrategyTestCase"("strategyId", "testCaseId");

-- CreateIndex
CREATE INDEX "StrategyTestCase_runId_status_idx" ON "StrategyTestCase"("runId", "status");

-- CreateIndex
CREATE INDEX "StrategyTestCase_runId_module_idx" ON "StrategyTestCase"("runId", "module");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyTestCase_runId_testCaseId_key" ON "StrategyTestCase"("runId", "testCaseId");

-- CreateIndex
CREATE INDEX "StrategyTestingBug_strategyId_status_idx" ON "StrategyTestingBug"("strategyId", "status");

-- CreateIndex
CREATE INDEX "StrategyTestingBug_status_severity_idx" ON "StrategyTestingBug"("status", "severity");

-- CreateIndex
CREATE INDEX "StrategyDailyHealthCheck_strategyId_checkDate_createdAt_idx" ON "StrategyDailyHealthCheck"("strategyId", "checkDate", "createdAt");

-- CreateIndex
CREATE INDEX "StrategyReleaseApproval_strategyId_strategyVersion_createdA_idx" ON "StrategyReleaseApproval"("strategyId", "strategyVersion", "createdAt");

-- CreateIndex
CREATE INDEX "StrategyReleaseApproval_strategyId_configHash_idx" ON "StrategyReleaseApproval"("strategyId", "configHash");

-- CreateIndex
CREATE INDEX "StrategyTestReport_strategyId_format_version_idx" ON "StrategyTestReport"("strategyId", "format", "version");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyTestReport_runId_format_key" ON "StrategyTestReport"("runId", "format");

-- AddForeignKey
ALTER TABLE "StrategyTestingSafetyConfig" ADD CONSTRAINT "StrategyTestingSafetyConfig_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestingRun" ADD CONSTRAINT "StrategyTestingRun_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestCase" ADD CONSTRAINT "StrategyTestCase_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StrategyTestingRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestCase" ADD CONSTRAINT "StrategyTestCase_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestingBug" ADD CONSTRAINT "StrategyTestingBug_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestingBug" ADD CONSTRAINT "StrategyTestingBug_foundInRunId_fkey" FOREIGN KEY ("foundInRunId") REFERENCES "StrategyTestingRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestingBug" ADD CONSTRAINT "StrategyTestingBug_resolvedInRunId_fkey" FOREIGN KEY ("resolvedInRunId") REFERENCES "StrategyTestingRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyDailyHealthCheck" ADD CONSTRAINT "StrategyDailyHealthCheck_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyReleaseApproval" ADD CONSTRAINT "StrategyReleaseApproval_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyReleaseApproval" ADD CONSTRAINT "StrategyReleaseApproval_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StrategyTestingRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestReport" ADD CONSTRAINT "StrategyTestReport_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyTestReport" ADD CONSTRAINT "StrategyTestReport_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StrategyTestingRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

