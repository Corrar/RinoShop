-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "professionalId" TEXT,
ADD COLUMN     "professionalName" TEXT,
ADD COLUMN     "slotMinutes" INTEGER;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "booking" JSONB NOT NULL DEFAULT '{}';
