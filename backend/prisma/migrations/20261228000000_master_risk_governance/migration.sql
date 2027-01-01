-- Master Risk Governance — mandatory seven-field strategy contract (v1.0)
-- Additive migration: no existing workflow/table is dropped or renamed.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "clientId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_clientId_key" ON "User"("clientId");

ALTER TABLE "Strategy"
  ADD COLUMN IF NOT EXISTS "riskGovernance" JSONB,
  ADD COLUMN IF NOT EXISTS "riskConfigId" TEXT,
  ADD COLUMN IF NOT EXISTS "riskConfigVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "riskGovernanceStatus" TEXT NOT NULL DEFAULT 'RISK_CONFIGURATION_PENDING',
  ADD COLUMN IF NOT EXISTS "riskGovernanceReport" JSONB,
  ADD COLUMN IF NOT EXISTS "riskGovernanceValidatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "riskGovernanceApprovedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "riskGovernanceApprovedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "kuberAlphaRiskValidation" JSONB,
  ADD COLUMN IF NOT EXISTS "kuberAlphaRiskValidatedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Strategy_riskConfigId_key" ON "Strategy"("riskConfigId");
CREATE INDEX IF NOT EXISTS "Strategy_riskGovernanceStatus_idx" ON "Strategy"("riskGovernanceStatus");

CREATE TABLE IF NOT EXISTS "RiskGovernancePolicy" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "policyType" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "clientId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "document" JSONB NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RiskGovernancePolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RiskGovernancePolicy_policyId_version_key" ON "RiskGovernancePolicy"("policyId", "version");
CREATE INDEX IF NOT EXISTS "RiskGovernancePolicy_policyType_active_idx" ON "RiskGovernancePolicy"("policyType", "active");
CREATE INDEX IF NOT EXISTS "RiskGovernancePolicy_ownerUserId_clientId_idx" ON "RiskGovernancePolicy"("ownerUserId", "clientId");

CREATE TABLE IF NOT EXISTS "RiskGovernanceAudit" (
    "id" TEXT NOT NULL,
    "strategyId" TEXT,
    "riskConfigId" TEXT,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "previousValue" JSONB,
    "newValue" JSONB,
    "actorId" TEXT,
    "actorRole" TEXT,
    "policyId" TEXT,
    "policyVersion" INTEGER,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiskGovernanceAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RiskGovernanceAudit_strategyId_createdAt_idx" ON "RiskGovernanceAudit"("strategyId", "createdAt");
CREATE INDEX IF NOT EXISTS "RiskGovernanceAudit_riskConfigId_createdAt_idx" ON "RiskGovernanceAudit"("riskConfigId", "createdAt");
