-- O cliente mudou a forma de pagamento na entrega: a de antes, quando e quem mudou. Só acrescenta
ALTER TABLE "Order" ADD COLUMN "payFrom" TEXT,
ADD COLUMN "payChangedAt" TIMESTAMP(3),
ADD COLUMN "payChangedById" TEXT;
