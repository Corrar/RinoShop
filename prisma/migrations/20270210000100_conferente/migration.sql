-- CreateTable
CREATE TABLE "ItemCheck" (
    "productId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "verdict" JSONB,
    "keep" BOOLEAN NOT NULL DEFAULT false,
    "undo" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemCheck_pkey" PRIMARY KEY ("productId")
);

-- AddForeignKey
ALTER TABLE "ItemCheck" ADD CONSTRAINT "ItemCheck_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

