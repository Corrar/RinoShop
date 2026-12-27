-- Conta das rotas e dos mapas do Google, por pedido e por mês. Só acrescenta
CREATE TABLE "OrderRoute" (
    "orderId" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "lastAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderRoute_pkey" PRIMARY KEY ("orderId","side")
);

CREATE TABLE "MapUse" (
    "month" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "MapUse_pkey" PRIMARY KEY ("month","kind")
);

CREATE INDEX "OrderRoute_lastAt_idx" ON "OrderRoute"("lastAt");

ALTER TABLE "OrderRoute" ADD CONSTRAINT "OrderRoute_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
