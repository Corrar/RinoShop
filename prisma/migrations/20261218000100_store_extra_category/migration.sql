-- Cadastro de empresa: até 2 categorias + "Outro" com texto livre

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "categoryOther" TEXT,
ADD COLUMN     "extraCategoryId" TEXT;

-- CreateIndex
CREATE INDEX "Store_extraCategoryId_idx" ON "Store"("extraCategoryId");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_extraCategoryId_fkey" FOREIGN KEY ("extraCategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Categoria "Outros": recebe quem escolhe só "Outro" no cadastro (a equipe pode mover a loja depois)
INSERT INTO "Category" ("id", "slug", "name", "icon", "color", "sortOrder", "active", "keywords")
VALUES ('cat_outros', 'outros', 'Outros', 'Store', '#BCBAB4', 99, true, 'outros,diversos,variados')
ON CONFLICT ("slug") DO NOTHING;
