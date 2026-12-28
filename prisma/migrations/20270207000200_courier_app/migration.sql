-- CreateTable
CREATE TABLE "CourierEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cents" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourierEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderTrack" (
    "orderId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "arrivingAt" TIMESTAMP(3),
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracy" INTEGER,
    "spotAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderTrack_pkey" PRIMARY KEY ("orderId")
);

-- CreateIndex
CREATE INDEX "CourierEntry_userId_day_idx" ON "CourierEntry"("userId", "day");

-- CreateIndex
CREATE INDEX "OrderTrack_spotAt_idx" ON "OrderTrack"("spotAt");

-- AddForeignKey
ALTER TABLE "CourierEntry" ADD CONSTRAINT "CourierEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTrack" ADD CONSTRAINT "OrderTrack_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

