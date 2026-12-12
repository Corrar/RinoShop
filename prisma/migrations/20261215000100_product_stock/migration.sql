-- Estoque simples: null = sem controle; cada pedido baixa, cancelamento devolve
ALTER TABLE "Product" ADD COLUMN "stock" INTEGER;
