-- O QR code de avaliação abre /a/<código>: o código sozinho encontra a loja
CREATE UNIQUE INDEX "Store_reviewCode_key" ON "Store"("reviewCode");
