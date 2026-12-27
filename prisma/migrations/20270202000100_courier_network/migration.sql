-- Rede de motoboys: cadastro, vagas, contratos, dias e registros. Só acrescenta; a rede nasce desligada
-- CreateEnum
CREATE TYPE "CourierStatus" AS ENUM ('DRAFT', 'PENDING', 'FIX', 'APPROVED', 'REJECTED', 'PAUSED', 'REMOVED');

-- CreateEnum
CREATE TYPE "CourierFileKind" AS ENUM ('CNH', 'CNH_BACK', 'SELFIE', 'COURSE', 'BIKE_DOC', 'PHOTO', 'PHOTO_NEW');

-- CreateEnum
CREATE TYPE "CourierJobKind" AS ENUM ('OPEN', 'INVITE', 'URGENT');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('PROPOSED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'NOT_CHOSEN', 'CANCELLED', 'DONE');

-- CreateEnum
CREATE TYPE "DealSide" AS ENUM ('STORE', 'COURIER');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailConfirmedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "courierCities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "courierNetwork" TEXT NOT NULL DEFAULT 'OFF',
ADD COLUMN     "courierSignupPaused" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "StoreStaff" ADD COLUMN     "endsAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CourierProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CourierStatus" NOT NULL DEFAULT 'DRAFT',
    "statusReason" TEXT NOT NULL DEFAULT '',
    "statusUntil" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "publicName" TEXT NOT NULL DEFAULT '',
    "legalName" TEXT NOT NULL DEFAULT '',
    "birthDate" DATE,
    "cpfHash" TEXT,
    "cpfSealed" TEXT,
    "meiCnpj" TEXT,
    "phone" TEXT,
    "phoneCode" TEXT,
    "phoneOkAt" TIMESTAMP(3),
    "citySlug" TEXT NOT NULL,
    "alsoCities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "available" BOOLEAN NOT NULL DEFAULT true,
    "hasBike" BOOLEAN NOT NULL DEFAULT false,
    "bikeModel" TEXT NOT NULL DEFAULT '',
    "bikeColor" TEXT NOT NULL DEFAULT '',
    "bikeYear" INTEGER,
    "plate" TEXT,
    "hasBag" BOOLEAN NOT NULL DEFAULT false,
    "cnhExpires" DATE,
    "items" JSONB NOT NULL DEFAULT '{}',
    "checkedAt" TIMESTAMP(3),
    "refSealed" TEXT,
    "invitedById" TEXT,
    "pixSealed" TEXT,
    "pixChangedAt" TIMESTAMP(3),
    "emergencySealed" TEXT,
    "insurance" TEXT,
    "inss" TEXT,
    "dailyFrom" INTEGER,
    "deliveryFrom" INTEGER,
    "termsVersion" TEXT,
    "termsAt" TIMESTAMP(3),
    "isTest" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourierProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierFile" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "kind" "CourierFileKind" NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierStore" (
    "storeId" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerCpfSealed" TEXT NOT NULL,
    "termsVersion" TEXT NOT NULL,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "allowedAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "pausedUntil" TIMESTAMP(3),
    "pauseReason" TEXT NOT NULL DEFAULT '',
    "unpaidLiftedAt" TIMESTAMP(3),

    CONSTRAINT "CourierStore_pkey" PRIMARY KEY ("storeId")
);

-- CreateTable
CREATE TABLE "CourierJob" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "idemKey" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "kind" "CourierJobKind" NOT NULL,
    "terms" JSONB NOT NULL,
    "slots" INTEGER NOT NULL DEFAULT 1,
    "firstAt" TIMESTAMP(3) NOT NULL,
    "lastAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierDeal" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "idemKey" TEXT NOT NULL,
    "jobId" TEXT,
    "storeId" TEXT,
    "profileId" TEXT,
    "replacesId" TEXT,
    "status" "DealStatus" NOT NULL DEFAULT 'PROPOSED',
    "waitingFor" "DealSide" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "countered" BOOLEAN NOT NULL DEFAULT false,
    "terms" JSONB NOT NULL,
    "termsHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "missingAck" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "modelVersion" TEXT NOT NULL,
    "contractSealed" TEXT,
    "contractHash" TEXT,
    "storeName" TEXT NOT NULL,
    "courierName" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "cancelledBy" "DealSide",
    "lastDayAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourierDeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierSignature" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "side" "DealSide" NOT NULL,
    "version" INTEGER NOT NULL,
    "termsHash" TEXT NOT NULL,
    "userId" TEXT,
    "confirmedBy" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL,
    "tz" TEXT NOT NULL,
    "evidenceSealed" TEXT NOT NULL,

    CONSTRAINT "CourierSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierDay" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "profileId" TEXT,
    "staffId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "goingAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "doorOkAt" TIMESTAMP(3),
    "doorOkBy" TEXT,
    "vioRead" BOOLEAN NOT NULL DEFAULT false,
    "bikeOut" JSONB,
    "bikeBack" JSONB,
    "endedAt" TIMESTAMP(3),
    "closeVersion" INTEGER NOT NULL DEFAULT 0,
    "closedBy" "DealSide",
    "appCount" INTEGER,
    "deliveries" INTEGER,
    "farDeliveries" INTEGER,
    "extraCents" INTEGER,
    "extraNote" TEXT NOT NULL DEFAULT '',
    "agreedAt" TIMESTAMP(3),
    "totalCents" INTEGER,
    "inssCents" INTEGER,
    "lateFeeCents" INTEGER,
    "dueAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "unpaidAt" TIMESTAMP(3),
    "unpaidReply" TEXT,
    "noShowAt" TIMESTAMP(3),
    "noShowReply" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledBy" "DealSide",
    "cancelKind" TEXT,
    "cancelReason" TEXT NOT NULL DEFAULT '',
    "remindedAt" TIMESTAMP(3),
    "nudgedAt" TIMESTAMP(3),

    CONSTRAINT "CourierDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierReview" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "by" "DealSide" NOT NULL,
    "asAgreed" BOOLEAN NOT NULL,
    "goodWork" BOOLEAN NOT NULL,
    "again" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierMute" (
    "storeId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "by" "DealSide" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierMute_pkey" PRIMARY KEY ("storeId","profileId","by")
);

-- CreateTable
CREATE TABLE "CourierCase" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "profileId" TEXT,
    "storeId" TEXT,
    "dayId" TEXT,
    "openedById" TEXT,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "autoPaused" BOOLEAN NOT NULL DEFAULT false,
    "defense" TEXT NOT NULL DEFAULT '',
    "defenseDue" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT NOT NULL DEFAULT '',
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourierBan" (
    "cpfHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierBan_pkey" PRIMARY KEY ("cpfHash")
);

-- CreateTable
CREATE TABLE "CourierEvent" (
    "id" TEXT NOT NULL,
    "profileId" TEXT,
    "storeId" TEXT,
    "dealId" TEXT,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourierProfile_userId_key" ON "CourierProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "CourierProfile_cpfHash_key" ON "CourierProfile"("cpfHash");

-- CreateIndex
CREATE INDEX "CourierProfile_status_available_citySlug_idx" ON "CourierProfile"("status", "available", "citySlug");

-- CreateIndex
CREATE INDEX "CourierProfile_submittedAt_idx" ON "CourierProfile"("submittedAt");

-- CreateIndex
CREATE INDEX "CourierFile_createdAt_idx" ON "CourierFile"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierFile_profileId_kind_key" ON "CourierFile"("profileId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "CourierJob_code_key" ON "CourierJob"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CourierJob_idemKey_key" ON "CourierJob"("idemKey");

-- CreateIndex
CREATE INDEX "CourierJob_storeId_createdAt_idx" ON "CourierJob"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "CourierJob_kind_closedAt_firstAt_idx" ON "CourierJob"("kind", "closedAt", "firstAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierDeal_number_key" ON "CourierDeal"("number");

-- CreateIndex
CREATE UNIQUE INDEX "CourierDeal_idemKey_key" ON "CourierDeal"("idemKey");

-- CreateIndex
CREATE INDEX "CourierDeal_jobId_idx" ON "CourierDeal"("jobId");

-- CreateIndex
CREATE INDEX "CourierDeal_storeId_status_createdAt_idx" ON "CourierDeal"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CourierDeal_profileId_status_createdAt_idx" ON "CourierDeal"("profileId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CourierDeal_lastDayAt_idx" ON "CourierDeal"("lastDayAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierSignature_dealId_side_version_key" ON "CourierSignature"("dealId", "side", "version");

-- CreateIndex
CREATE INDEX "CourierDay_profileId_startsAt_idx" ON "CourierDay"("profileId", "startsAt");

-- CreateIndex
CREATE INDEX "CourierDay_staffId_idx" ON "CourierDay"("staffId");

-- CreateIndex
CREATE INDEX "CourierDay_startsAt_idx" ON "CourierDay"("startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierDay_dealId_startsAt_key" ON "CourierDay"("dealId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CourierReview_dealId_by_key" ON "CourierReview"("dealId", "by");

-- CreateIndex
CREATE INDEX "CourierMute_profileId_idx" ON "CourierMute"("profileId");

-- CreateIndex
CREATE INDEX "CourierCase_status_createdAt_idx" ON "CourierCase"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CourierCase_openedById_createdAt_idx" ON "CourierCase"("openedById", "createdAt");

-- CreateIndex
CREATE INDEX "CourierEvent_profileId_createdAt_idx" ON "CourierEvent"("profileId", "createdAt");

-- CreateIndex
CREATE INDEX "CourierEvent_createdAt_idx" ON "CourierEvent"("createdAt");

-- AddForeignKey
ALTER TABLE "CourierProfile" ADD CONSTRAINT "CourierProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierFile" ADD CONSTRAINT "CourierFile_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CourierProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierStore" ADD CONSTRAINT "CourierStore_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierJob" ADD CONSTRAINT "CourierJob_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDeal" ADD CONSTRAINT "CourierDeal_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "CourierJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDeal" ADD CONSTRAINT "CourierDeal_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDeal" ADD CONSTRAINT "CourierDeal_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CourierProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierSignature" ADD CONSTRAINT "CourierSignature_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CourierDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CourierDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CourierProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StoreStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierReview" ADD CONSTRAINT "CourierReview_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CourierDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierMute" ADD CONSTRAINT "CourierMute_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourierMute" ADD CONSTRAINT "CourierMute_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CourierProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------- o Prisma não escreve o que vem abaixo (há um aviso no schema.prisma) ----------

-- uma proposta viva por vaga e motoboy; quem retirou ou foi recusado pode se candidatar de novo
CREATE UNIQUE INDEX "CourierDeal_live_key" ON "CourierDeal"("jobId", "profileId") WHERE "status" IN ('PROPOSED', 'ACCEPTED', 'DONE');

-- contrato fechado sempre tem o texto cifrado, o código dele e a hora
ALTER TABLE "CourierDeal" ADD CONSTRAINT "CourierDeal_signed" CHECK (
  "status" NOT IN ('ACCEPTED', 'DONE')
  OR ("contractHash" IS NOT NULL AND "contractSealed" IS NOT NULL AND "acceptedAt" IS NOT NULL));

ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_time" CHECK ("endsAt" > "startsAt");

-- nada negativo, e o INSS nunca passa do total
ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_money" CHECK (
  COALESCE("appCount", 0) >= 0 AND COALESCE("deliveries", 0) >= 0 AND COALESCE("farDeliveries", 0) >= 0
  AND COALESCE("extraCents", 0) >= 0 AND COALESCE("lateFeeCents", 0) >= 0 AND COALESCE("totalCents", 0) >= 0
  AND COALESCE("inssCents", 0) BETWEEN 0 AND COALESCE("totalCents", 0));
