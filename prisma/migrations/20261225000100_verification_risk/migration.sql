-- AlterTable
ALTER TABLE "StoreVerification" ADD COLUMN     "prohibited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "risk" TEXT,
ADD COLUMN     "trigger" TEXT NOT NULL DEFAULT 'signup';
