-- Equipe da loja: atendente (pedidos e "acabou") e entregador (só as entregas dele)
CREATE TYPE "StaffRole" AS ENUM ('ATTENDANT', 'COURIER');

CREATE TABLE "StoreStaff" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "role" "StaffRole" NOT NULL,
    "name" TEXT NOT NULL,
    "inviteHash" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "joinedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StoreStaff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoreStaff_inviteHash_key" ON "StoreStaff"("inviteHash");
CREATE UNIQUE INDEX "StoreStaff_storeId_userId_key" ON "StoreStaff"("storeId", "userId");
CREATE INDEX "StoreStaff_userId_idx" ON "StoreStaff"("userId");
ALTER TABLE "StoreStaff" ADD CONSTRAINT "StoreStaff_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreStaff" ADD CONSTRAINT "StoreStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "courierId" TEXT;
CREATE INDEX "Order_courierId_status_idx" ON "Order"("courierId", "status");
ALTER TABLE "Order" ADD CONSTRAINT "Order_courierId_fkey" FOREIGN KEY ("courierId") REFERENCES "StoreStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
