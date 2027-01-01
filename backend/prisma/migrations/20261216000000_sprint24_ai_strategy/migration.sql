-- CreateEnum
CREATE TYPE "AiConversationStatus" AS ENUM ('ACTIVE', 'CONFIGURATION_READY', 'PENDING_APPROVAL', 'APPROVED', 'SAVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AiApprovalDecision" AS ENUM ('APPROVED', 'REJECTED', 'CHANGES_REQUESTED');

-- AlterTable
ALTER TABLE "Strategy" ADD COLUMN     "creationMode" "CreationMode" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "AIStrategyConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "status" "AiConversationStatus" NOT NULL DEFAULT 'ACTIVE',
    "messages" JSONB NOT NULL,
    "requirements" JSONB NOT NULL,
    "fieldSources" JSONB NOT NULL,
    "pendingQuestions" JSONB NOT NULL,
    "assumptions" JSONB NOT NULL,
    "warnings" JSONB NOT NULL,
    "latestGenerationId" TEXT,
    "approvedGenerationId" TEXT,
    "savedStrategyId" TEXT,
    "savedTemplateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIStrategyConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIStrategyGenerationRecord" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "generationNumber" INTEGER NOT NULL,
    "config" JSONB NOT NULL,
    "validation" JSONB NOT NULL,
    "explanation" TEXT,
    "fieldSources" JSONB NOT NULL,
    "missingFields" JSONB,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIStrategyGenerationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyApprovalRecord" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT,
    "generationId" TEXT,
    "decision" "AiApprovalDecision" NOT NULL,
    "decidedById" TEXT,
    "notes" TEXT,
    "configHash" TEXT NOT NULL,
    "approvedConfig" JSONB NOT NULL,
    "ruleTemplateId" TEXT,
    "strategyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyApprovalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AIStrategyConversation_userId_status_idx" ON "AIStrategyConversation"("userId", "status");

-- CreateIndex
CREATE INDEX "AIStrategyConversation_updatedAt_idx" ON "AIStrategyConversation"("updatedAt");

-- CreateIndex
CREATE INDEX "AIStrategyGenerationRecord_conversationId_idx" ON "AIStrategyGenerationRecord"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "AIStrategyGenerationRecord_conversationId_generationNumber_key" ON "AIStrategyGenerationRecord"("conversationId", "generationNumber");

-- CreateIndex
CREATE INDEX "StrategyApprovalRecord_conversationId_idx" ON "StrategyApprovalRecord"("conversationId");

-- CreateIndex
CREATE INDEX "StrategyApprovalRecord_decision_createdAt_idx" ON "StrategyApprovalRecord"("decision", "createdAt");

-- CreateIndex
CREATE INDEX "StrategyApprovalRecord_strategyId_idx" ON "StrategyApprovalRecord"("strategyId");

-- AddForeignKey
ALTER TABLE "AIStrategyConversation" ADD CONSTRAINT "AIStrategyConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIStrategyGenerationRecord" ADD CONSTRAINT "AIStrategyGenerationRecord_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIStrategyConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyApprovalRecord" ADD CONSTRAINT "StrategyApprovalRecord_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIStrategyConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyApprovalRecord" ADD CONSTRAINT "StrategyApprovalRecord_generationId_fkey" FOREIGN KEY ("generationId") REFERENCES "AIStrategyGenerationRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyApprovalRecord" ADD CONSTRAINT "StrategyApprovalRecord_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
