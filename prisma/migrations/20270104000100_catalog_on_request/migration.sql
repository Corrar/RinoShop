-- Produtos sob consulta: loja com muitos itens não precisa cadastrar o estoque (aditivo)
ALTER TABLE "Store" ADD COLUMN "catalogOnRequest" BOOLEAN NOT NULL DEFAULT false;
