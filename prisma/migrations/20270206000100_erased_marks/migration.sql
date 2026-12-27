-- Código embaralhado de quem apagou a conta, por 12 meses (lib/erased-marks.ts). Não guarda o dado nem aponta para conta, loja ou cupom
-- CreateTable
CREATE TABLE "ErasedMark" (
    "hash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ErasedMark_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE INDEX "ErasedMark_expiresAt_idx" ON "ErasedMark"("expiresAt");
