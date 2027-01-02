-- CreateEnum
CREATE TYPE "CreationMode" AS ENUM ('EXTERNAL_SOURCE', 'MANUAL', 'AI_ASSISTED');

-- CreateEnum
CREATE TYPE "BaseStrategyStatus" AS ENUM ('DRAFT', 'CONFIGURATION_PENDING', 'VALIDATION_PENDING', 'APPROVAL_PENDING', 'APPROVED', 'ACTIVE', 'PAUSED', 'DISABLED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "StrategyInstanceStatus" AS ENUM ('CREATED', 'EXECUTING', 'PARTIALLY_FILLED', 'OPEN', 'EXIT_PENDING', 'CLOSED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "ExternalSourceStatus" AS ENUM ('DISCONNECTED', 'CONNECTING', 'CONNECTED', 'AUTH_FAILED', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "ExternalAuthType" AS ENUM ('API_KEY', 'JWT_LOGIN', 'OAUTH2_CLIENT_CREDENTIALS', 'BASIC', 'HMAC_WEBHOOK', 'NONE');

-- CreateEnum
CREATE TYPE "SignalDirection" AS ENUM ('ENTRY', 'EXIT', 'PARTIAL_EXIT', 'LEG_EXIT', 'MODIFY', 'CANCEL');

-- CreateEnum
CREATE TYPE "SignalProcessingStatus" AS ENUM ('RECEIVED', 'MAPPED', 'HELD_NO_MAPPING', 'REJECTED_INVALID', 'DUPLICATE', 'FORWARDED');

-- CreateEnum
CREATE TYPE "InstanceLegStatus" AS ENUM ('PENDING', 'SUBMITTED', 'OPEN', 'PARTIALLY_FILLED', 'CLOSED', 'REJECTED');

-- CreateTable
CREATE TABLE "ExternalSourceConnection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "apiBaseUrl" TEXT NOT NULL,
    "authType" "ExternalAuthType" NOT NULL,
    "credentialCipher" TEXT,
    "credentialKeyVersion" INTEGER NOT NULL DEFAULT 1,
    "credentialRotatedAt" TIMESTAMP(3),
    "clientId" TEXT,
    "username" TEXT,
    "settings" JSONB,
    "status" "ExternalSourceStatus" NOT NULL DEFAULT 'DISCONNECTED',
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSuccessAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "lastErrorAt" TIMESTAMP(3),
    "lastErrorCode" TEXT,
    "lastErrorMessage" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalSourceConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalStrategyCatalog" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "strategyType" TEXT,
    "legStructure" JSONB,
    "providerStatus" TEXT,
    "isTradable" BOOLEAN NOT NULL DEFAULT true,
    "providerUpdatedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalStrategyCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyRuleTemplate" (
    "id" TEXT NOT NULL,
    "templateCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "creationMode" "CreationMode" NOT NULL DEFAULT 'EXTERNAL_SOURCE',
    "sourceId" TEXT,
    "externalStrategyId" TEXT,
    "baseStrategyId" TEXT,
    "baseStrategyVersion" TEXT,
    "status" "BaseStrategyStatus" NOT NULL DEFAULT 'DRAFT',
    "configVersion" INTEGER NOT NULL DEFAULT 1,
    "riskConfig" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyRuleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalStrategyMapping" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "catalogId" TEXT NOT NULL,
    "ruleTemplateId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mappedById" TEXT,
    "mappedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalStrategyMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyInstance" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "creationMode" "CreationMode" NOT NULL,
    "baseStrategyId" TEXT,
    "baseStrategyVersion" TEXT,
    "ruleTemplateId" TEXT,
    "sourceId" TEXT,
    "externalStrategyId" TEXT,
    "underlying" TEXT NOT NULL,
    "exchange" TEXT,
    "segment" TEXT,
    "tradingDate" DATE NOT NULL,
    "status" "StrategyInstanceStatus" NOT NULL DEFAULT 'CREATED',
    "configVersion" INTEGER NOT NULL DEFAULT 1,
    "configSnapshot" JSONB,
    "notes" TEXT,
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "realizedPnl" DECIMAL(18,2),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyInstance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyInstanceLeg" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "legNumber" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "strikeMethod" TEXT NOT NULL DEFAULT 'ATM',
    "strike" DECIMAL(18,4),
    "expiry" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "lotSize" INTEGER,
    "lots" INTEGER NOT NULL DEFAULT 1,
    "externalLegId" TEXT,
    "status" "InstanceLegStatus" NOT NULL DEFAULT 'PENDING',
    "entryPrice" DECIMAL(18,4),
    "exitPrice" DECIMAL(18,4),
    "filledQuantity" INTEGER NOT NULL DEFAULT 0,
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyInstanceLeg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalSignalRecord" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "catalogId" TEXT,
    "externalTradeReferenceId" TEXT NOT NULL,
    "externalEntrySignalId" TEXT,
    "externalExitSignalId" TEXT,
    "direction" "SignalDirection" NOT NULL,
    "status" "SignalProcessingStatus" NOT NULL DEFAULT 'RECEIVED',
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "mappedInstanceId" TEXT,
    "failureCode" TEXT,
    "failureMessage" TEXT,

    CONSTRAINT "ExternalSignalRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalTradeReferenceMapping" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "externalStrategyId" TEXT NOT NULL,
    "externalTradeReferenceId" TEXT NOT NULL,
    "externalEntrySignalId" TEXT,
    "ruleTemplateId" TEXT,
    "instanceId" TEXT NOT NULL,
    "instrument" TEXT NOT NULL,
    "tradingDate" DATE NOT NULL,
    "configVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalTradeReferenceMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategyIdSequence" (
    "id" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "scrip" TEXT NOT NULL,
    "tradingDate" DATE NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategyIdSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "result" JSONB,
    "resourceId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalSourceConnection_status_idx" ON "ExternalSourceConnection"("status");

-- CreateIndex
CREATE INDEX "ExternalSourceConnection_isEnabled_idx" ON "ExternalSourceConnection"("isEnabled");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalSourceConnection_provider_name_key" ON "ExternalSourceConnection"("provider", "name");

-- CreateIndex
CREATE INDEX "ExternalStrategyCatalog_sourceId_isTradable_idx" ON "ExternalStrategyCatalog"("sourceId", "isTradable");

-- CreateIndex
CREATE INDEX "ExternalStrategyCatalog_name_idx" ON "ExternalStrategyCatalog"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalStrategyCatalog_sourceId_externalStrategyId_key" ON "ExternalStrategyCatalog"("sourceId", "externalStrategyId");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyRuleTemplate_templateCode_key" ON "StrategyRuleTemplate"("templateCode");

-- CreateIndex
CREATE INDEX "StrategyRuleTemplate_sourceId_externalStrategyId_idx" ON "StrategyRuleTemplate"("sourceId", "externalStrategyId");

-- CreateIndex
CREATE INDEX "StrategyRuleTemplate_isActive_idx" ON "StrategyRuleTemplate"("isActive");

-- CreateIndex
CREATE INDEX "StrategyRuleTemplate_creationMode_idx" ON "StrategyRuleTemplate"("creationMode");

-- CreateIndex
CREATE INDEX "ExternalStrategyMapping_ruleTemplateId_idx" ON "ExternalStrategyMapping"("ruleTemplateId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalStrategyMapping_sourceId_externalStrategyId_key" ON "ExternalStrategyMapping"("sourceId", "externalStrategyId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalStrategyMapping_catalogId_key" ON "ExternalStrategyMapping"("catalogId");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyInstance_instanceId_key" ON "StrategyInstance"("instanceId");

-- CreateIndex
CREATE INDEX "StrategyInstance_tradingDate_status_idx" ON "StrategyInstance"("tradingDate", "status");

-- CreateIndex
CREATE INDEX "StrategyInstance_baseStrategyId_idx" ON "StrategyInstance"("baseStrategyId");

-- CreateIndex
CREATE INDEX "StrategyInstance_underlying_tradingDate_idx" ON "StrategyInstance"("underlying", "tradingDate");

-- CreateIndex
CREATE INDEX "StrategyInstance_status_idx" ON "StrategyInstance"("status");

-- CreateIndex
CREATE INDEX "StrategyInstanceLeg_instanceId_status_idx" ON "StrategyInstanceLeg"("instanceId", "status");

-- CreateIndex
CREATE INDEX "StrategyInstanceLeg_externalLegId_idx" ON "StrategyInstanceLeg"("externalLegId");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyInstanceLeg_instanceId_legNumber_key" ON "StrategyInstanceLeg"("instanceId", "legNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalSignalRecord_idempotencyKey_key" ON "ExternalSignalRecord"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ExternalSignalRecord_sourceId_externalTradeReferenceId_idx" ON "ExternalSignalRecord"("sourceId", "externalTradeReferenceId");

-- CreateIndex
CREATE INDEX "ExternalSignalRecord_status_receivedAt_idx" ON "ExternalSignalRecord"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "ExternalSignalRecord_externalStrategyId_idx" ON "ExternalSignalRecord"("externalStrategyId");

-- CreateIndex
CREATE INDEX "ExternalTradeReferenceMapping_instanceId_idx" ON "ExternalTradeReferenceMapping"("instanceId");

-- CreateIndex
CREATE INDEX "ExternalTradeReferenceMapping_sourceId_tradingDate_idx" ON "ExternalTradeReferenceMapping"("sourceId", "tradingDate");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalTradeReferenceMapping_sourceId_externalTradeReferen_key" ON "ExternalTradeReferenceMapping"("sourceId", "externalTradeReferenceId");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyIdSequence_scopeKey_key" ON "StrategyIdSequence"("scopeKey");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_status_idx" ON "IdempotencyRecord"("status");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_scope_key_key" ON "IdempotencyRecord"("scope", "key");

-- AddForeignKey
ALTER TABLE "ExternalSourceConnection" ADD CONSTRAINT "ExternalSourceConnection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStrategyCatalog" ADD CONSTRAINT "ExternalStrategyCatalog_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ExternalSourceConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyRuleTemplate" ADD CONSTRAINT "StrategyRuleTemplate_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ExternalSourceConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyRuleTemplate" ADD CONSTRAINT "StrategyRuleTemplate_baseStrategyId_fkey" FOREIGN KEY ("baseStrategyId") REFERENCES "Strategy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyRuleTemplate" ADD CONSTRAINT "StrategyRuleTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStrategyMapping" ADD CONSTRAINT "ExternalStrategyMapping_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ExternalSourceConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStrategyMapping" ADD CONSTRAINT "ExternalStrategyMapping_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "ExternalStrategyCatalog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStrategyMapping" ADD CONSTRAINT "ExternalStrategyMapping_ruleTemplateId_fkey" FOREIGN KEY ("ruleTemplateId") REFERENCES "StrategyRuleTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStrategyMapping" ADD CONSTRAINT "ExternalStrategyMapping_mappedById_fkey" FOREIGN KEY ("mappedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyInstance" ADD CONSTRAINT "StrategyInstance_baseStrategyId_fkey" FOREIGN KEY ("baseStrategyId") REFERENCES "Strategy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyInstance" ADD CONSTRAINT "StrategyInstance_ruleTemplateId_fkey" FOREIGN KEY ("ruleTemplateId") REFERENCES "StrategyRuleTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyInstance" ADD CONSTRAINT "StrategyInstance_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ExternalSourceConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyInstance" ADD CONSTRAINT "StrategyInstance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyInstanceLeg" ADD CONSTRAINT "StrategyInstanceLeg_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "StrategyInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSignalRecord" ADD CONSTRAINT "ExternalSignalRecord_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ExternalSourceConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSignalRecord" ADD CONSTRAINT "ExternalSignalRecord_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "ExternalStrategyCatalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSignalRecord" ADD CONSTRAINT "ExternalSignalRecord_mappedInstanceId_fkey" FOREIGN KEY ("mappedInstanceId") REFERENCES "StrategyInstance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalTradeReferenceMapping" ADD CONSTRAINT "ExternalTradeReferenceMapping_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "StrategyInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
