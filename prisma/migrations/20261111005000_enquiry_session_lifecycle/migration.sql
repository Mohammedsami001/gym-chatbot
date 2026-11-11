-- AlterTable
ALTER TABLE "EnquirySession" ADD COLUMN     "lastCustomerActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill lastCustomerActivityAt from historical answers, session activity events, or startedAt
UPDATE "EnquirySession" s
SET "lastCustomerActivityAt" = COALESCE(
  (
    SELECT MAX(t.ts)
    FROM (
      SELECT MAX(a."answeredAt") AS ts FROM "AnswerHistory" a WHERE a."sessionId" = s."id"
      UNION ALL
      SELECT MAX(e."createdAt") AS ts FROM "ActivityEvent" e WHERE e."sessionId" = s."id"
      UNION ALL
      SELECT s."startedAt" AS ts
    ) t
  ),
  s."startedAt"
);

-- Archive any pre-existing duplicate ACTIVE sessions per (gymId, customerId), keeping the newest active one
WITH ranked_active AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "gymId", "customerId"
      ORDER BY "lastCustomerActivityAt" DESC, "startedAt" DESC, "id" DESC
    ) AS rn
  FROM "EnquirySession"
  WHERE "status" = 'ACTIVE'
)
UPDATE "EnquirySession" s
SET
  "status" = 'ABANDONED',
  "abandonedAt" = COALESCE(s."abandonedAt", NOW())
FROM ranked_active r
WHERE s."id" = r."id" AND r.rn > 1;

-- CreateIndex
CREATE INDEX "EnquirySession_status_lastCustomerActivityAt_idx" ON "EnquirySession"("status", "lastCustomerActivityAt");

-- CreateIndex
CREATE UNIQUE INDEX "EnquirySession_gymId_customerId_active_key" ON "EnquirySession"("gymId", "customerId") WHERE ("status" = 'ACTIVE');

