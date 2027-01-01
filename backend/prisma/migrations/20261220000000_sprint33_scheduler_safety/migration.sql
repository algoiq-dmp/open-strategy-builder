-- CreateTable
CREATE TABLE "BackgroundJobLease" (
    "jobName" TEXT NOT NULL,
    "owner" TEXT,
    "expiresAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BackgroundJobLease_pkey" PRIMARY KEY ("jobName")
);

-- CreateTable
CREATE TABLE "WebhookQuotaWindow" (
    "sourceId" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookQuotaWindow_pkey" PRIMARY KEY ("sourceId","windowStart")
);

-- CreateIndex
CREATE INDEX "WebhookQuotaWindow_windowStart_idx" ON "WebhookQuotaWindow"("windowStart");
