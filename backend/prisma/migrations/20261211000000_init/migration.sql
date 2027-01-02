-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "level" INTEGER NOT NULL DEFAULT 0,
    "permissions" TEXT[],
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT,
    "name" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'viewer',
    "roleId" TEXT,
    "desk" TEXT NOT NULL DEFAULT 'Default',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Strategy" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "family" TEXT,
    "category" TEXT,
    "version" TEXT NOT NULL DEFAULT '1.0.0',
    "ownerId" TEXT,
    "owner" TEXT,
    "riskProfile" TEXT,
    "objective" TEXT,
    "notes" TEXT,
    "tags" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "packagePath" TEXT,
    "packageVersion" INTEGER,
    "marketSelection" JSONB,
    "eligibility" JSONB,
    "entryRules" JSONB,
    "strikeConfig" JSONB,
    "hedgeConfig" JSONB,
    "positionSizing" JSONB,
    "adjustments" JSONB,
    "stopLossConfig" JSONB,
    "exitConfig" JSONB,
    "portfolioRules" JSONB,
    "journalConfig" JSONB,
    "legRelationship" JSONB,
    "widthConfig" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Strategy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyLeg" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "legNumber" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "strikeMethod" TEXT NOT NULL,
    "strikeDistance" INTEGER NOT NULL DEFAULT 0,
    "expiry" TEXT NOT NULL DEFAULT 'WEEKLY',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "lotRatio" INTEGER NOT NULL DEFAULT 1,
    "hedgeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "adjustmentAllowed" BOOLEAN NOT NULL DEFAULT true,
    "independentStop" BOOLEAN NOT NULL DEFAULT false,
    "independentExit" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "delta" DOUBLE PRECISION,
    "premium" DOUBLE PRECISION,
    "probability" DOUBLE PRECISION,
    "expectedMove" BOOLEAN,
    "aiEnabled" BOOLEAN,
    "fixedPrice" DOUBLE PRECISION,
    "targetCredit" DOUBLE PRECISION,
    "exitType" TEXT,
    "exitValue" DOUBLE PRECISION,
    "exitPercentage" DOUBLE PRECISION,
    "timeExit" INTEGER,
    "stopType" TEXT,
    "stopValue" DOUBLE PRECISION,
    "emergencyStop" DOUBLE PRECISION,
    "trailingStop" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyLeg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyVersion" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyDNA" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "signature" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "components" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyDNA_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdjustmentTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "trigger" JSONB,
    "conditions" JSONB,
    "action" TEXT NOT NULL,
    "actionParams" JSONB,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "maxExecutions" INTEGER NOT NULL DEFAULT 3,
    "coolingPeriod" INTEGER NOT NULL DEFAULT 30,
    "dependencies" TEXT[],
    "executionOrder" INTEGER NOT NULL,
    "target" TEXT NOT NULL DEFAULT 'ENTIRE_PORTFOLIO',
    "targetLegIds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdjustmentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntryRule" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 1,
    "groupId" TEXT,

    CONSTRAINT "EntryRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "userId" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeJournalEntry" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "marketData" JSONB,
    "greeks" JSONB,
    "premium" JSONB,
    "strikes" JSONB,
    "entryData" JSONB,
    "adjustments" JSONB,
    "exitData" JSONB,
    "pnl" JSONB,
    "costs" JSONB,
    "margin" JSONB,
    "aiNotes" TEXT,
    "operatorNotes" TEXT,
    "lessons" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeJournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompilerSession" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "inputType" TEXT NOT NULL DEFAULT 'TEXT',
    "inputRaw" TEXT,
    "aiModel" TEXT NOT NULL DEFAULT 'gpt-4o',
    "aiProvider" TEXT NOT NULL DEFAULT 'openai',
    "generatedStrategy" JSONB,
    "packagePath" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompilerSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompilerMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "messageType" TEXT NOT NULL DEFAULT 'ANSWER',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompilerMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompilerRequirement" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "questionsAsked" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CompilerRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KnowledgeEntry" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "tags" TEXT[],
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceSessionId" TEXT,
    "embedding" DOUBLE PRECISION[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneratedOutput" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GeneratedOutput_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Role_name_key" ON "Role"("name");

-- CreateIndex
CREATE INDEX "Role_name_idx" ON "Role"("name");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_token_key" ON "RefreshToken"("token");

-- CreateIndex
CREATE INDEX "RefreshToken_token_idx" ON "RefreshToken"("token");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_username_idx" ON "User"("username");

-- CreateIndex
CREATE INDEX "Strategy_ownerId_idx" ON "Strategy"("ownerId");

-- CreateIndex
CREATE INDEX "Strategy_status_idx" ON "Strategy"("status");

-- CreateIndex
CREATE INDEX "Strategy_ownerId_status_idx" ON "Strategy"("ownerId", "status");

-- CreateIndex
CREATE INDEX "Strategy_status_updatedAt_idx" ON "Strategy"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "StrategyLeg_strategyId_idx" ON "StrategyLeg"("strategyId");

-- CreateIndex
CREATE INDEX "StrategyVersion_strategyId_idx" ON "StrategyVersion"("strategyId");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyDNA_strategyId_key" ON "StrategyDNA"("strategyId");

-- CreateIndex
CREATE INDEX "StrategyDNA_strategyId_idx" ON "StrategyDNA"("strategyId");

-- CreateIndex
CREATE INDEX "AdjustmentTemplate_type_idx" ON "AdjustmentTemplate"("type");

-- CreateIndex
CREATE INDEX "AdjustmentTemplate_name_idx" ON "AdjustmentTemplate"("name");

-- CreateIndex
CREATE INDEX "EntryRule_strategyId_idx" ON "EntryRule"("strategyId");

-- CreateIndex
CREATE INDEX "AuditLog_strategyId_idx" ON "AuditLog"("strategyId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_timestamp_idx" ON "AuditLog"("timestamp");

-- CreateIndex
CREATE INDEX "TradeJournalEntry_strategyId_idx" ON "TradeJournalEntry"("strategyId");

-- CreateIndex
CREATE INDEX "CompilerSession_userId_idx" ON "CompilerSession"("userId");

-- CreateIndex
CREATE INDEX "CompilerSession_status_idx" ON "CompilerSession"("status");

-- CreateIndex
CREATE INDEX "CompilerMessage_sessionId_idx" ON "CompilerMessage"("sessionId");

-- CreateIndex
CREATE INDEX "CompilerRequirement_sessionId_idx" ON "CompilerRequirement"("sessionId");

-- CreateIndex
CREATE INDEX "CompilerRequirement_category_idx" ON "CompilerRequirement"("category");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_category_idx" ON "KnowledgeEntry"("category");

-- CreateIndex
CREATE INDEX "KnowledgeEntry_source_idx" ON "KnowledgeEntry"("source");

-- CreateIndex
CREATE INDEX "GeneratedOutput_strategyId_idx" ON "GeneratedOutput"("strategyId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Strategy" ADD CONSTRAINT "Strategy_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyLeg" ADD CONSTRAINT "StrategyLeg_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyVersion" ADD CONSTRAINT "StrategyVersion_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyDNA" ADD CONSTRAINT "StrategyDNA_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryRule" ADD CONSTRAINT "EntryRule_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeJournalEntry" ADD CONSTRAINT "TradeJournalEntry_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompilerSession" ADD CONSTRAINT "CompilerSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompilerMessage" ADD CONSTRAINT "CompilerMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CompilerSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompilerRequirement" ADD CONSTRAINT "CompilerRequirement_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CompilerSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedOutput" ADD CONSTRAINT "GeneratedOutput_strategyId_fkey" FOREIGN KEY ("strategyId") REFERENCES "Strategy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

