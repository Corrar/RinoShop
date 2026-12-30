-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "monthly" JSONB;

-- CreateTable
CREATE TABLE "ClientPlan" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "orderId" TEXT,
    "name" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "visits" INTEGER,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientPlan_orderId_key" ON "ClientPlan"("orderId");

-- CreateIndex
CREATE INDEX "ClientPlan_storeId_endsOn_idx" ON "ClientPlan"("storeId", "endsOn");

-- CreateIndex
CREATE INDEX "ClientPlan_clientId_idx" ON "ClientPlan"("clientId");

-- AddForeignKey
ALTER TABLE "ClientPlan" ADD CONSTRAINT "ClientPlan_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientPlan" ADD CONSTRAINT "ClientPlan_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

