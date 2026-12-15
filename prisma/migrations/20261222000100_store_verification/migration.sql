-- CreateTable
CREATE TABLE "StoreVerification" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "verdict" TEXT,
    "confidence" DOUBLE PRECISION,
    "summary" TEXT NOT NULL DEFAULT '',
    "checks" JSONB NOT NULL DEFAULT '[]',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "outcome" TEXT,
    "model" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "StoreVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreVerification_storeId_createdAt_idx" ON "StoreVerification"("storeId", "createdAt");

-- AddForeignKey
ALTER TABLE "StoreVerification" ADD CONSTRAINT "StoreVerification_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
