-- AlterTable
ALTER TABLE "LoyaltyCard" ADD COLUMN     "walletGoogleAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "loyaltyCardColor" TEXT,
ADD COLUMN     "loyaltyCardName" TEXT,
ADD COLUMN     "loyaltyCardStyle" TEXT,
ADD COLUMN     "loyaltyRewardAmount" INTEGER,
ADD COLUMN     "loyaltyRewardProductId" TEXT,
ADD COLUMN     "loyaltyRewardType" TEXT NOT NULL DEFAULT 'PERCENT',
ADD COLUMN     "loyaltyStampIcon" TEXT;

-- CreateIndex
CREATE INDEX "Store_loyaltyRewardProductId_idx" ON "Store"("loyaltyRewardProductId");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_loyaltyRewardProductId_fkey" FOREIGN KEY ("loyaltyRewardProductId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
