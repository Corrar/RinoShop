-- Dia encerrado antes da hora libera o motoboy para outro trabalho no mesmo dia: dia encerrado sai da trava.
-- "Voltar o dia" confere antes se ele já tem outro trabalho; se dois toques passarem juntos, a trava recusa.
ALTER TABLE "CourierDay" DROP CONSTRAINT "CourierDay_no_overlap";

ALTER TABLE "CourierDay" ADD CONSTRAINT "CourierDay_no_overlap"
  EXCLUDE USING gist ("profileId" WITH =, tsrange("startsAt", "endsAt") WITH &&)
  WHERE ("cancelledAt" IS NULL AND "endedAt" IS NULL AND "profileId" IS NOT NULL);
