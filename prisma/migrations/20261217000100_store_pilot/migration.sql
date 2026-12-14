-- Projeto piloto: as 10 primeiras empresas cadastradas ganham uma vaga numerada (1 a 10).
-- Coluna opcional: lojas que já existem ficam fora do piloto (null).
ALTER TABLE "Store" ADD COLUMN "pilotNumber" INTEGER;
CREATE UNIQUE INDEX "Store_pilotNumber_key" ON "Store"("pilotNumber");
