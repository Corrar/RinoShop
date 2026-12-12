-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "deliveryZones" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "deliveryZonesOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "neighborhoods" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "neighborhood" TEXT NOT NULL DEFAULT '';

