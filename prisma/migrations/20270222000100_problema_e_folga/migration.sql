-- AlterTable
ALTER TABLE "CourierProfile" ADD COLUMN     "awayUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "RiderTrouble" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiderTrouble_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "RiderTrouble_at_idx" ON "RiderTrouble"("at");

-- AddForeignKey
ALTER TABLE "RiderTrouble" ADD CONSTRAINT "RiderTrouble_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
