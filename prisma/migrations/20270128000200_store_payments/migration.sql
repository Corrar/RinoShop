-- formas de pagamento que a loja aceita (quem já está no app continua com todas)
ALTER TABLE "Store" ADD COLUMN "payments" TEXT NOT NULL DEFAULT 'PIX,CARD,CASH';
