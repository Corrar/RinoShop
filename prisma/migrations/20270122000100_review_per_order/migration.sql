-- Avaliação por pedido (antes: uma por loja e cliente), com foto, e selo do cartão para quem avalia
ALTER TABLE "Review" ADD COLUMN "orderId" TEXT,
  ADD COLUMN "photoUrl" TEXT,
  ADD COLUMN "photoStatus" TEXT;
DROP INDEX "Review_storeId_userId_key";
CREATE UNIQUE INDEX "Review_orderId_key" ON "Review"("orderId");
CREATE INDEX "Review_storeId_userId_idx" ON "Review"("storeId", "userId");
CREATE INDEX "Review_userId_idx" ON "Review"("userId");
CREATE INDEX "Review_photoStatus_idx" ON "Review"("photoStatus");
ALTER TABLE "Review" ADD CONSTRAINT "Review_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LoyaltyCard" ADD COLUMN "lastReviewStampAt" TIMESTAMP(3);
ALTER TABLE "Store" ADD COLUMN "loyaltyReviewStamp" BOOLEAN NOT NULL DEFAULT true;
