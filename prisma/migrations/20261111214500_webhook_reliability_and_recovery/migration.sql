-- CreateEnum
CREATE TYPE "WebhookProvider" AS ENUM ('BOTSAILOR', 'META_CLOUD');

-- CreateEnum
CREATE TYPE "WebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "WebhookFailureCategory" AS ENUM ('TRANSIENT', 'PERMANENT', 'AUTH', 'VALIDATION');

-- CreateEnum
CREATE TYPE "WebhookRecoveryTrigger" AS ENUM ('AUTO_RETRY', 'MANUAL_STAFF_RETRY');

-- CreateEnum
CREATE TYPE "WebhookRecoveryStatus" AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED', 'SKIPPED_CONCURRENT');

-- AlterTable
ALTER TABLE "InboundWhatsAppMessage" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "gymId" TEXT,
    "tenantScopeKey" TEXT NOT NULL DEFAULT '__unresolved__',
    "provider" "WebhookProvider" NOT NULL,
    "sourceType" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "providerEventId" TEXT,
    "fingerprint" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "phoneE164" TEXT,
    "customerId" TEXT,
    "leadId" TEXT,
    "sessionId" TEXT,
    "status" "WebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "failureCategory" "WebhookFailureCategory",
    "isRetryable" BOOLEAN NOT NULL DEFAULT false,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "nextRetryAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "exhaustedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "diagnosticKeys" JSONB,
    "sanitizedPayload" JSONB,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookRecoveryAttempt" (
    "id" TEXT NOT NULL,
    "webhookEventId" TEXT NOT NULL,
    "gymId" TEXT,
    "triggerType" "WebhookRecoveryTrigger" NOT NULL,
    "triggeredByAccountId" TEXT,
    "attemptNumber" INTEGER NOT NULL,
    "status" "WebhookRecoveryStatus" NOT NULL,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "WebhookRecoveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebhookEvent_status_isRetryable_nextRetryAt_idx" ON "WebhookEvent"("status", "isRetryable", "nextRetryAt");

-- CreateIndex
CREATE INDEX "WebhookEvent_gymId_status_receivedAt_idx" ON "WebhookEvent"("gymId", "status", "receivedAt");

-- CreateIndex
CREATE INDEX "WebhookEvent_gymId_phoneE164_idx" ON "WebhookEvent"("gymId", "phoneE164");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_scope_provider_dedupeKey_key" ON "WebhookEvent"("tenantScopeKey", "provider", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_inflight_lock_key" ON "WebhookEvent"("tenantScopeKey", "provider", "eventType", "fingerprint") WHERE ("status" = 'PROCESSING');

-- CreateIndex
CREATE INDEX "WebhookRecoveryAttempt_webhookEventId_startedAt_idx" ON "WebhookRecoveryAttempt"("webhookEventId", "startedAt");

-- CreateIndex
CREATE INDEX "WebhookRecoveryAttempt_gymId_startedAt_idx" ON "WebhookRecoveryAttempt"("gymId", "startedAt");

-- AddForeignKey
ALTER TABLE "WebhookEvent" ADD CONSTRAINT "WebhookEvent_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookRecoveryAttempt" ADD CONSTRAINT "WebhookRecoveryAttempt_webhookEventId_fkey" FOREIGN KEY ("webhookEventId") REFERENCES "WebhookEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

