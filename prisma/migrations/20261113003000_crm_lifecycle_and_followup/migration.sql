-- CreateEnum
CREATE TYPE "EnquiryProgress" AS ENUM ('GREETING_ONLY', 'EXPLORING_MEMBERSHIP', 'DETAILS_PENDING', 'DETAILS_SUBMITTED', 'TRIAL_REQUESTED', 'TRIAL_PENDING_CONFIRMATION');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Lead" ALTER COLUMN "calculatedPriority" SET DEFAULT 'LOW';
ALTER TABLE "Lead" ADD COLUMN "enquiryProgress" "EnquiryProgress" NOT NULL DEFAULT 'GREETING_ONLY';
ALTER TABLE "Lead" ADD COLUMN "enquiryProgressOverride" "EnquiryProgress";
ALTER TABLE "Lead" ADD COLUMN "followUpRequired" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Lead" ADD COLUMN "followUpStatus" "FollowUpStatus";
ALTER TABLE "Lead" ADD COLUMN "followUpScheduledAt" TIMESTAMP(3);
ALTER TABLE "Lead" ADD COLUMN "followUpNotes" TEXT;

-- AlterTable
ALTER TABLE "EnquirySession" ADD COLUMN "progress" "EnquiryProgress" NOT NULL DEFAULT 'GREETING_ONLY';

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "customerId" TEXT,
    "sessionId" TEXT,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedById" TEXT,
    "createdById" TEXT,
    "isAutomatic" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lead_gymId_enquiryProgress_idx" ON "Lead"("gymId", "enquiryProgress");

-- CreateIndex
CREATE INDEX "Lead_gymId_followUpRequired_followUpStatus_idx" ON "Lead"("gymId", "followUpRequired", "followUpStatus");

-- CreateIndex
CREATE INDEX "FollowUp_gymId_status_scheduledAt_idx" ON "FollowUp"("gymId", "status", "scheduledAt");

-- CreateIndex
CREATE INDEX "FollowUp_leadId_createdAt_idx" ON "FollowUp"("leadId", "createdAt");

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "EnquirySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "GymAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "GymAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
