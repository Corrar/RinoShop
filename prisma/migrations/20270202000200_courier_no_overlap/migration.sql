-- O mesmo motoboy nunca fica com dois horários que se cruzam (dia cancelado ou sem perfil não conta).
-- É a segunda proteção: a primeira é travar a linha do perfil e conferir, no fechamento do contrato.
-- Fica separada porque usa a primeira extensão do projeto: se o banco de produção não aceitar, só isto sai.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_no_overlap"
  EXCLUDE USING gist ("profileId" WITH =, tsrange("startsAt", "endsAt") WITH &&)
  WHERE ("cancelledAt" IS NULL AND "profileId" IS NOT NULL);
