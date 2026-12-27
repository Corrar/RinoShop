-- "Serve até N pessoas" do item (null = não informado; por kg fica em measure.serves)
ALTER TABLE "Product" ADD COLUMN "serves" INTEGER;

-- denúncia de item: item apagado depois deixa a denúncia na fila, só sem o item
ALTER TABLE "Report" ADD COLUMN "productId" TEXT;
CREATE INDEX "Report_productId_idx" ON "Report"("productId");
ALTER TABLE "Report" ADD CONSTRAINT "Report_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
