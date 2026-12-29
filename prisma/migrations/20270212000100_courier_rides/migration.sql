-- Entrega feita (histórico e dinheiro na mão) e o acerto do dinheiro com a loja. Só acrescenta
CREATE TABLE "CashDrop" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "cents" INTEGER NOT NULL,
    "rides" INTEGER NOT NULL,
    "saidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byStore" BOOLEAN NOT NULL DEFAULT false,
    "okAt" TIMESTAMP(3),
    "countedCents" INTEGER,
    "answeredAt" TIMESTAMP(3),
    "answeredById" TEXT,

    CONSTRAINT "CashDrop_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CourierRide" (
    "orderId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL,
    "payCents" INTEGER,
    "cashCents" INTEGER,
    "openPrice" BOOLEAN NOT NULL DEFAULT false,
    "dropId" TEXT,

    CONSTRAINT "CourierRide_pkey" PRIMARY KEY ("orderId")
);
CREATE INDEX "CashDrop_staffId_saidAt_idx" ON "CashDrop"("staffId", "saidAt");
CREATE INDEX "CourierRide_staffId_dropId_idx" ON "CourierRide"("staffId", "dropId");
CREATE INDEX "CourierRide_dropId_idx" ON "CourierRide"("dropId");
ALTER TABLE "CashDrop" ADD CONSTRAINT "CashDrop_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StoreStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CashDrop" ADD CONSTRAINT "CashDrop_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CourierRide" ADD CONSTRAINT "CourierRide_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourierRide" ADD CONSTRAINT "CourierRide_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StoreStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourierRide" ADD CONSTRAINT "CourierRide_dropId_fkey" FOREIGN KEY ("dropId") REFERENCES "CashDrop"("id") ON DELETE SET NULL ON UPDATE CASCADE;
