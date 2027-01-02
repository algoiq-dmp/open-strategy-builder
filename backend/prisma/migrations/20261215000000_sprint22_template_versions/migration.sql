-- CreateTable
CREATE TABLE "StrategyRuleTemplateVersion" (
    "id" TEXT NOT NULL,
    "ruleTemplateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT,
    "riskConfig" JSONB NOT NULL,
    "changeNote" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyRuleTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StrategyRuleTemplateVersion_ruleTemplateId_createdAt_idx" ON "StrategyRuleTemplateVersion"("ruleTemplateId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyRuleTemplateVersion_ruleTemplateId_version_key" ON "StrategyRuleTemplateVersion"("ruleTemplateId", "version");

-- AddForeignKey
ALTER TABLE "StrategyRuleTemplateVersion" ADD CONSTRAINT "StrategyRuleTemplateVersion_ruleTemplateId_fkey" FOREIGN KEY ("ruleTemplateId") REFERENCES "StrategyRuleTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyRuleTemplateVersion" ADD CONSTRAINT "StrategyRuleTemplateVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
