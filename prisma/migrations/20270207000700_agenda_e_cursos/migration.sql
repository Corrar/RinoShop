-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "course" JSONB,
ADD COLUMN     "returnDays" INTEGER;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "returnRemindedAt" TIMESTAMP(3),
ADD COLUMN     "slotDayRemindedAt" TIMESTAMP(3),
ADD COLUMN     "slotHourRemindedAt" TIMESTAMP(3),
ADD COLUMN     "slotMoves" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AgendaBlock" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "proId" TEXT,
    "day" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "start" INTEGER NOT NULL,
    "end" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgendaBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseClass" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "days" INTEGER[],
    "start" INTEGER NOT NULL,
    "end" INTEGER NOT NULL,
    "seats" INTEGER NOT NULL,
    "teacher" TEXT NOT NULL DEFAULT '',
    "startsOn" TEXT,
    "open" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseClass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT,
    "classId" TEXT,
    "userId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "tokenHash" TEXT NOT NULL,
    "idemKey" TEXT NOT NULL,
    "courseName" TEXT NOT NULL,
    "classText" TEXT NOT NULL DEFAULT '',
    "studentName" TEXT NOT NULL,
    "guardianName" TEXT NOT NULL DEFAULT '',
    "customerPhone" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "monthly" INTEGER,
    "enrollFee" INTEGER,
    "material" INTEGER,
    "lessonsMonth" INTEGER,
    "lessonMin" INTEGER,
    "slot" TEXT,
    "slotMinutes" INTEGER,
    "professionalId" TEXT,
    "professionalName" TEXT,
    "reply" TEXT NOT NULL DEFAULT '',
    "answeredAt" TIMESTAMP(3),
    "cancelledBy" TEXT,
    "storeRemindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnrollmentWatch" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnrollmentWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseLesson" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "professionalId" TEXT,
    "professionalName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseLesson_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgendaBlock_storeId_endDay_idx" ON "AgendaBlock"("storeId", "endDay");

-- CreateIndex
CREATE INDEX "CourseClass_productId_idx" ON "CourseClass"("productId");

-- CreateIndex
CREATE INDEX "CourseClass_storeId_idx" ON "CourseClass"("storeId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_idemKey_key" ON "Enrollment"("idemKey");

-- CreateIndex
CREATE INDEX "Enrollment_storeId_status_createdAt_idx" ON "Enrollment"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Enrollment_classId_status_idx" ON "Enrollment"("classId", "status");

-- CreateIndex
CREATE INDEX "Enrollment_userId_idx" ON "Enrollment"("userId");

-- CreateIndex
CREATE INDEX "Enrollment_storeId_slot_idx" ON "Enrollment"("storeId", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentWatch_enrollmentId_endpoint_key" ON "EnrollmentWatch"("enrollmentId", "endpoint");

-- CreateIndex
CREATE INDEX "CourseLesson_storeId_slot_idx" ON "CourseLesson"("storeId", "slot");

-- CreateIndex
CREATE INDEX "CourseLesson_enrollmentId_idx" ON "CourseLesson"("enrollmentId");

-- AddForeignKey
ALTER TABLE "AgendaBlock" ADD CONSTRAINT "AgendaBlock_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "CourseClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentWatch" ADD CONSTRAINT "EnrollmentWatch_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseLesson" ADD CONSTRAINT "CourseLesson_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseLesson" ADD CONSTRAINT "CourseLesson_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

