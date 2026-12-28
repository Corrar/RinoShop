-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "lessonRules" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Enrollment" ADD COLUMN     "askedAt" TIMESTAMP(3),
ADD COLUMN     "availability" JSONB,
ADD COLUMN     "availabilityNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "holdMissedAt" TIMESTAMP(3),
ADD COLUMN     "holdUntil" TIMESTAMP(3),
ADD COLUMN     "lessonsTotal" INTEGER,
ADD COLUMN     "missCounts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "offers" JSONB,
ADD COLUMN     "offersAt" TIMESTAMP(3),
ADD COLUMN     "perWeek" INTEGER,
ADD COLUMN     "trialDays" INTEGER,
ADD COLUMN     "trialEndedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CourseLesson" ADD COLUMN     "classId" TEXT,
ADD COLUMN     "dayRemindedAt" TIMESTAMP(3),
ADD COLUMN     "hourRemindedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AgendaWeekly" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "proId" TEXT,
    "days" INTEGER[],
    "start" INTEGER NOT NULL,
    "end" INTEGER NOT NULL,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaWeekly_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgendaWeekly_storeId_idx" ON "AgendaWeekly"("storeId");

-- CreateIndex
CREATE INDEX "Enrollment_holdUntil_idx" ON "Enrollment"("holdUntil");

-- CreateIndex
CREATE INDEX "CourseLesson_status_slot_idx" ON "CourseLesson"("status", "slot");

-- AddForeignKey
ALTER TABLE "AgendaWeekly" ADD CONSTRAINT "AgendaWeekly_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
