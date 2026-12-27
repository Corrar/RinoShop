-- Código de entrega e como a entrega foi confirmada (lib/handoff.ts). Pedido sem linha aqui não pede código:
-- os que já estavam a caminho quando isto entrar no ar terminam como antes
-- CreateTable
CREATE TABLE "OrderHandoff" (
    "orderId" TEXT NOT NULL,
    "code" TEXT,
    "misses" INTEGER NOT NULL DEFAULT 0,
    "askedAt" TIMESTAMP(3),
    "askReason" TEXT,
    "leftWith" TEXT,
    "via" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderHandoff_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE INDEX "OrderHandoff_confirmedById_idx" ON "OrderHandoff"("confirmedById");

-- AddForeignKey
ALTER TABLE "OrderHandoff" ADD CONSTRAINT "OrderHandoff_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderHandoff" ADD CONSTRAINT "OrderHandoff_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

