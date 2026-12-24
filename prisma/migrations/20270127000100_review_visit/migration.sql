-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "reviewCode" TEXT;

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "visitKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Review_visitKey_key" ON "Review"("visitKey");
