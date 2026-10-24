-- CreateTable
CREATE TABLE "GymAccount" (
    "id" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GymAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DashboardSession" (
    "id" TEXT NOT NULL,
    "gymAccountId" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "sessionTokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DashboardSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GymAccount_gymId_key" ON "GymAccount"("gymId");

-- CreateIndex
CREATE UNIQUE INDEX "GymAccount_email_key" ON "GymAccount"("email");

-- CreateIndex
CREATE INDEX "GymAccount_email_idx" ON "GymAccount"("email");

-- CreateIndex
CREATE INDEX "GymAccount_gymId_idx" ON "GymAccount"("gymId");

-- CreateIndex
CREATE UNIQUE INDEX "DashboardSession_sessionTokenHash_key" ON "DashboardSession"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "DashboardSession_sessionTokenHash_idx" ON "DashboardSession"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "DashboardSession_gymId_expiresAt_idx" ON "DashboardSession"("gymId", "expiresAt");

-- AddForeignKey
ALTER TABLE "GymAccount" ADD CONSTRAINT "GymAccount_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardSession" ADD CONSTRAINT "DashboardSession_gymAccountId_fkey" FOREIGN KEY ("gymAccountId") REFERENCES "GymAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardSession" ADD CONSTRAINT "DashboardSession_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym"("id") ON DELETE CASCADE ON UPDATE CASCADE;
