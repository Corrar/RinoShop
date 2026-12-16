-- Prestadores de serviço: loja que presta serviço, preço "a partir de"/sob orçamento e horário preferido
ALTER TABLE "Store" ADD COLUMN "offersServices" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "priceType" TEXT NOT NULL DEFAULT 'FIXED';
ALTER TABLE "Order" ADD COLUMN "preferredSlot" TEXT;
