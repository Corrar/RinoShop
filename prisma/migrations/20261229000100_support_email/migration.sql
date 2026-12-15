-- CreateTable
CREATE TABLE "SupportEmail" (
    "id" TEXT NOT NULL,
    "emailId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "fromName" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'outros',
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "replied" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "summary" TEXT NOT NULL DEFAULT '',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupportEmail_emailId_key" ON "SupportEmail"("emailId");

-- CreateIndex
CREATE INDEX "SupportEmail_createdAt_idx" ON "SupportEmail"("createdAt");

-- CreateIndex
CREATE INDEX "SupportEmail_fromEmail_createdAt_idx" ON "SupportEmail"("fromEmail", "createdAt");
