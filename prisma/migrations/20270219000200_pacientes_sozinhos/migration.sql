-- AlterTable
ALTER TABLE "StoreClient" ADD COLUMN     "calledOn" TEXT;

-- CreateTable
CREATE TABLE "ClientIntake" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tokenHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "data" TEXT,
    "doneAt" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientIntake_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientIntake_clientId_createdAt_idx" ON "ClientIntake"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientIntake_storeId_doneAt_idx" ON "ClientIntake"("storeId", "doneAt");

-- AddForeignKey
ALTER TABLE "ClientIntake" ADD CONSTRAINT "ClientIntake_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientIntake" ADD CONSTRAINT "ClientIntake_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

