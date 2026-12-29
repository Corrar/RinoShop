-- Item que vem mais de um ("Combo 2 açaís"): o cliente monta cada um. { units, name }; null = item comum
ALTER TABLE "Product" ADD COLUMN "build" JSONB;
