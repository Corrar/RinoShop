-- Ajudante das peças: outras fotos da peça, o que saiu no balcão e o que chegou, e o que a loja deixou no automático. Só acrescenta
ALTER TABLE "Product" ADD COLUMN "photos" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Store" ADD COLUMN "pieceAgent" JSONB NOT NULL DEFAULT '{}';
CREATE TABLE "PieceMove" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sizeId" TEXT NOT NULL DEFAULT '',
    "colorId" TEXT NOT NULL DEFAULT '',
    "qty" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceMove_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PieceMove_storeId_createdAt_idx" ON "PieceMove"("storeId", "createdAt");
CREATE INDEX "PieceMove_productId_idx" ON "PieceMove"("productId");
ALTER TABLE "PieceMove" ADD CONSTRAINT "PieceMove_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PieceMove" ADD CONSTRAINT "PieceMove_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
