-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "dealId" TEXT,
ADD COLUMN     "dealTitle" TEXT;

-- CreateTable
CREATE TABLE "StoreDeal" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "days" JSONB NOT NULL DEFAULT '[]',
    "startDay" TEXT,
    "endDay" TEXT,
    "from" TEXT NOT NULL DEFAULT '00:00',
    "to" TEXT NOT NULL DEFAULT '00:00',
    "sections" JSONB NOT NULL DEFAULT '[]',
    "productIds" JSONB NOT NULL DEFAULT '[]',
    "minQty" INTEGER NOT NULL DEFAULT 1,
    "each" BOOLEAN NOT NULL DEFAULT false,
    "discountType" TEXT NOT NULL DEFAULT 'FIXED',
    "discountValue" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreDeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreDeal_storeId_idx" ON "StoreDeal"("storeId");

-- CreateIndex
CREATE INDEX "Order_dealId_idx" ON "Order"("dealId");

-- AddForeignKey
ALTER TABLE "StoreDeal" ADD CONSTRAINT "StoreDeal_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "StoreDeal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

