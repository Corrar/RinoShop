-- Combo: produtos da loja que vêm juntos por um preço só [{ productId, qty }] (vazio = produto comum)
ALTER TABLE "Product" ADD COLUMN "comboItems" JSONB NOT NULL DEFAULT '[]';
-- Dias e horário em que o produto é vendido { days, from, to } (null = sempre)
ALTER TABLE "Product" ADD COLUMN "saleHours" JSONB;
