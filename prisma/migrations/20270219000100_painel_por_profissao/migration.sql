-- Painel por profissão: profissão da loja, pacientes, avaliações, consultas marcadas pela loja e relatórios. Só acrescenta
-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "clientsTermsAt" TIMESTAMP(3),
ADD COLUMN     "councilId" TEXT,
ADD COLUMN     "proName" TEXT,
ADD COLUMN     "trade" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "clientId" TEXT;

-- CreateTable
CREATE TABLE "StoreClient" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "data" TEXT NOT NULL,
    "returnOn" TEXT,
    "lastSeenOn" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreClient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientRecord" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreVisit" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "professionalId" TEXT,
    "professionalName" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'RETURN',
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientReport" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "tokenHash" TEXT,
    "expiresAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreClient_storeId_archivedAt_name_idx" ON "StoreClient"("storeId", "archivedAt", "name");

-- CreateIndex
CREATE INDEX "StoreClient_storeId_returnOn_idx" ON "StoreClient"("storeId", "returnOn");

-- CreateIndex
CREATE INDEX "ClientRecord_clientId_kind_day_idx" ON "ClientRecord"("clientId", "kind", "day");

-- CreateIndex
CREATE INDEX "StoreVisit_storeId_slot_idx" ON "StoreVisit"("storeId", "slot");

-- CreateIndex
CREATE INDEX "StoreVisit_clientId_idx" ON "StoreVisit"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientReport_tokenHash_key" ON "ClientReport"("tokenHash");

-- CreateIndex
CREATE INDEX "ClientReport_clientId_createdAt_idx" ON "ClientReport"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_clientId_idx" ON "Order"("clientId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreClient" ADD CONSTRAINT "StoreClient_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientRecord" ADD CONSTRAINT "ClientRecord_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreVisit" ADD CONSTRAINT "StoreVisit_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreVisit" ADD CONSTRAINT "StoreVisit_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientReport" ADD CONSTRAINT "ClientReport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "StoreClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

