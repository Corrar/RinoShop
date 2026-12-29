-- Coleta: quem entrega chegou na loja, e o pedido está pronto para buscar. Só acrescenta
ALTER TABLE "DeliveryOffer" ADD COLUMN "arrivedAt" TIMESTAMP(3);
ALTER TABLE "DeliveryOffer" ADD COLUMN "packedAt" TIMESTAMP(3);
