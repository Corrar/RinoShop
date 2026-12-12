-- Loja: exclusão lógica
ALTER TABLE "Store" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Pedido: apagar a loja não leva mais os pedidos junto
ALTER TABLE "Order" DROP CONSTRAINT "Order_storeId_fkey";
ALTER TABLE "Order" ADD CONSTRAINT "Order_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Pedido: só o hash SHA-256 do token do link (os links já enviados continuam valendo)
ALTER TABLE "Order" ADD COLUMN "tokenHash" TEXT;
UPDATE "Order" SET "tokenHash" = encode(sha256(convert_to("token", 'UTF8')), 'hex') WHERE "token" IS NOT NULL;
DROP INDEX "Order_token_key";
ALTER TABLE "Order" DROP COLUMN "token";
CREATE UNIQUE INDEX "Order_tokenHash_key" ON "Order"("tokenHash");

-- Itens do pedido em tabela própria
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT,
    "name" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Copia os itens dos pedidos que já existem (linhas fora do formato ficam de fora)
INSERT INTO "OrderItem" ("id", "orderId", "productId", "name", "qty", "unitPrice", "note")
SELECT
    'oi_' || md5(o."id" || ':' || e.ord::text),
    o."id",
    p."id",
    left(coalesce(e.item->>'name', ''), 200),
    (e.item->>'qty')::int,
    (e.item->>'unitPrice')::int,
    left(coalesce(e.item->>'note', ''), 200)
FROM "Order" o
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o."items") = 'array' THEN o."items" ELSE '[]'::jsonb END)
    WITH ORDINALITY AS e(item, ord)
LEFT JOIN "Product" p ON p."id" = e.item->>'productId'
WHERE (e.item->>'qty') ~ '^[0-9]{1,6}$' AND (e.item->>'unitPrice') ~ '^-?[0-9]{1,9}$';
