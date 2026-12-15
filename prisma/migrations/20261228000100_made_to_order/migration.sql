-- Sob encomenda: prazo em dias no produto e no pedido (null = pronta entrega)
ALTER TABLE "Product" ADD COLUMN "leadTimeDays" INTEGER;
ALTER TABLE "Order" ADD COLUMN "leadTimeDays" INTEGER;
