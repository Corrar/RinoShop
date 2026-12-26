-- Preço por kg ou medida: { unit, min, step, weigh, serves } (null = preço por item)
ALTER TABLE "Product" ADD COLUMN "measure" JSONB;
