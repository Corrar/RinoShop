-- Minha moto: km, lembretes e km no gasto anotado. Só acrescenta
ALTER TABLE "CourierEntry" ADD COLUMN "km" INTEGER;
CREATE TABLE "RiderBike" (
    "userId" TEXT NOT NULL,
    "km" INTEGER,
    "kmDay" DATE,
    "care" JSONB NOT NULL DEFAULT '{}',
    CONSTRAINT "RiderBike_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "RiderBike" ADD CONSTRAINT "RiderBike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
