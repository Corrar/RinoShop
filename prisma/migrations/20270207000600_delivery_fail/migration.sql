-- "Não consegui entregar": o que o entregador contou e o que a loja respondeu. Só acrescenta
CREATE TABLE "DeliveryFail" (
    "orderId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "tries" INTEGER NOT NULL DEFAULT 1,
    "failedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answer" TEXT,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "DeliveryFail_pkey" PRIMARY KEY ("orderId")
);
CREATE INDEX "DeliveryFail_failedAt_idx" ON "DeliveryFail"("failedAt");
ALTER TABLE "DeliveryFail" ADD CONSTRAINT "DeliveryFail_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
