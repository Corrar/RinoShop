-- Lembrete de sacola esquecida: um resumo por aparelho (loja e quantos itens)
CREATE TABLE "CartReminder" (
    "id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "items" INTEGER NOT NULL,
    "cartAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "remindedAt" TIMESTAMP(3),

    CONSTRAINT "CartReminder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CartReminder_endpoint_key" ON "CartReminder"("endpoint");

CREATE INDEX "CartReminder_cartAt_idx" ON "CartReminder"("cartAt");

ALTER TABLE "CartReminder" ADD CONSTRAINT "CartReminder_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
