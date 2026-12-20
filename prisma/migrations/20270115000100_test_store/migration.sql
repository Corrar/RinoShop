-- Loja de teste: abre por link, fica fora das vitrines e das contagens
ALTER TABLE "Store" ADD COLUMN "isTest" BOOLEAN NOT NULL DEFAULT false;
