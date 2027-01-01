-- CreateEnum
CREATE TYPE "StoreCashKind" AS ENUM ('IN', 'OUT');

-- CreateTable
CREATE TABLE "StoreCashEntry" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "kind" "StoreCashKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL,
    "idemKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreCashEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreCashEntry_storeId_day_idx" ON "StoreCashEntry"("storeId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "StoreCashEntry_storeId_idemKey_key" ON "StoreCashEntry"("storeId", "idemKey");

-- AddForeignKey
ALTER TABLE "StoreCashEntry" ADD CONSTRAINT "StoreCashEntry_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
