-- Minha moto: as últimas anotações de km, para calcular os km de hoje. Só acrescenta
ALTER TABLE "RiderBike" ADD COLUMN "marks" JSONB NOT NULL DEFAULT '[]';
