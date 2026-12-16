-- Cupom de boas-vindas: só vale no primeiro pedido do cliente na loja (aditivo)
ALTER TABLE "Coupon" ADD COLUMN "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false;
