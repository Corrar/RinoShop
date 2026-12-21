-- CreateTable
CREATE TABLE "StoreWhatsApp" (
    "storeId" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "displayPhone" TEXT NOT NULL DEFAULT '',
    "verifiedName" TEXT NOT NULL DEFAULT '',
    "accessToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastError" TEXT,
    "autoReply" BOOLEAN NOT NULL DEFAULT true,
    "statusUpdates" BOOLEAN NOT NULL DEFAULT true,
    "greeting" TEXT NOT NULL DEFAULT '',
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreWhatsApp_pkey" PRIMARY KEY ("storeId")
);

-- CreateTable
CREATE TABLE "WhatsAppContact" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "lastInboundAt" TIMESTAMP(3) NOT NULL,
    "lastInboundId" TEXT NOT NULL DEFAULT '',
    "lastBotReplyAt" TIMESTAMP(3),
    "pausedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreWhatsApp_phoneNumberId_key" ON "StoreWhatsApp"("phoneNumberId");

-- CreateIndex
CREATE INDEX "StoreWhatsApp_wabaId_idx" ON "StoreWhatsApp"("wabaId");

-- CreateIndex
CREATE INDEX "WhatsAppContact_lastInboundAt_idx" ON "WhatsAppContact"("lastInboundAt");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppContact_storeId_waId_key" ON "WhatsAppContact"("storeId", "waId");

-- AddForeignKey
ALTER TABLE "StoreWhatsApp" ADD CONSTRAINT "StoreWhatsApp_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppContact" ADD CONSTRAINT "WhatsAppContact_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

