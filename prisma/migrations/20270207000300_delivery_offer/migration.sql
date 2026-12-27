-- Pedido oferecido a quem vai entregar (aceitar ou recusar). Só acrescenta
CREATE TABLE "DeliveryOffer" (
    "orderId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "refusedAt" TIMESTAMP(3),
    "cents" INTEGER,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "geoAt" TIMESTAMP(3),

    CONSTRAINT "DeliveryOffer_pkey" PRIMARY KEY ("orderId")
);

CREATE INDEX "DeliveryOffer_staffId_idx" ON "DeliveryOffer"("staffId");

ALTER TABLE "DeliveryOffer" ADD CONSTRAINT "DeliveryOffer_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
