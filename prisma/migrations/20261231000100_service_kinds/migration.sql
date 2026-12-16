-- Serviços por ramo: ramo e agenda da loja; duração e perguntas do serviço (tudo aditivo)
ALTER TABLE "Store" ADD COLUMN "serviceKind" TEXT;
ALTER TABLE "Store" ADD COLUMN "serviceAgenda" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Product" ADD COLUMN "durationMin" INTEGER;
ALTER TABLE "Product" ADD COLUMN "questions" JSONB NOT NULL DEFAULT '[]';
