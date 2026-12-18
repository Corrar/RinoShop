-- Pix da loja dentro do pedido
ALTER TABLE "Store" ADD COLUMN "pixKey" TEXT;
ALTER TABLE "Order" ADD COLUMN "pixKey" TEXT,
  ADD COLUMN "pixClaimedAt" TIMESTAMP(3),
  ADD COLUMN "paidAt" TIMESTAMP(3);
