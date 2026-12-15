-- AlterEnum
ALTER TYPE "StoreStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "rejectReason" TEXT;
