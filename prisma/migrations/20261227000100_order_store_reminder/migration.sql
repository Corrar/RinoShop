-- Lembrete ao lojista de pedido parado sem aceite
ALTER TABLE "Order" ADD COLUMN "storeRemindedAt" TIMESTAMP(3);
