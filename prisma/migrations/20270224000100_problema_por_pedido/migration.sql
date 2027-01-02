-- AlterTable
ALTER TABLE "RiderTrouble" ADD COLUMN     "orderIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
