-- CreateEnum
CREATE TYPE "AccountRole" AS ENUM ('SUPERADMIN', 'OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'INVITED');

-- CreateEnum
CREATE TYPE "BotSailorIntegrationStatus" AS ENUM ('REQUESTED', 'AWAITING_META_AUTHORIZATION', 'META_AUTHORIZED', 'BOTSAILOR_SETUP', 'TESTING', 'CONNECTED', 'FAILED', 'DISCONNECTED');

-- AlterTable
ALTER TABLE "Gym" ADD COLUMN "contactEmail" TEXT,
ADD COLUMN "contactPhone" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "description" TEXT,
ADD COLUMN "operatingHours" TEXT,
ADD COLUMN "logoUrl" TEXT,
ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "GymAccount" ALTER COLUMN "gymId" DROP NOT NULL,
ADD COLUMN "name" TEXT,
ADD COLUMN "role" "AccountRole" NOT NULL DEFAULT 'OWNER',
ADD COLUMN "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE';

-- DropIndex
DROP INDEX IF EXISTS "GymAccount_gymId_key";

-- CreateIndex
CREATE INDEX "GymAccount_gymId_role_idx" ON "GymAccount"("gymId", "role");

-- AlterTable
ALTER TABLE "DashboardSession" ALTER COLUMN "gymId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "BotSailorIntegration" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "status" "BotSailorIntegrationStatus" NOT NULL DEFAULT 'REQUESTED',
    "phoneE164" TEXT,
    "displayPhoneNumber" TEXT,
    "metaPortfolioId" TEXT,
    "wabaId" TEXT,
    "botId" TEXT,
    "webhookTokenHash" TEXT NOT NULL,
    "webhookTokenPrefix" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metaAuthorizedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "lastWebhookAt" TIMESTAMP(3),
    "adminNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotSailorIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BotSailorIntegration_gymId_key" ON "BotSailorIntegration"("gymId");

-- CreateIndex
CREATE UNIQUE INDEX "BotSailorIntegration_webhookTokenHash_key" ON "BotSailorIntegration"("webhookTokenHash");

-- CreateIndex
CREATE INDEX "BotSailorIntegration_webhookTokenHash_idx" ON "BotSailorIntegration"("webhookTokenHash");

-- CreateIndex
CREATE INDEX "BotSailorIntegration_gymId_status_idx" ON "BotSailorIntegration"("gymId", "status");

-- AddForeignKey
ALTER TABLE "BotSailorIntegration" ADD CONSTRAINT "BotSailorIntegration_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

