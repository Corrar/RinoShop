-- lembrete semanal por e-mail para o dono sem aparelho com avisos (dá para desligar)
ALTER TABLE "Store" ADD COLUMN "weeklyEmail" BOOLEAN NOT NULL DEFAULT true;

-- cidade escolhida no app na hora da busca (as antigas ficam sem)
ALTER TABLE "SearchLog" ADD COLUMN "citySlug" TEXT;

-- "Quero essa loja no Vitraa"
CREATE TABLE "StoreRequest" (
    "id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "citySlug" TEXT NOT NULL,
    "visitor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StoreRequest_term_citySlug_visitor_key" ON "StoreRequest"("term", "citySlug", "visitor");
CREATE INDEX "StoreRequest_createdAt_idx" ON "StoreRequest"("createdAt");
