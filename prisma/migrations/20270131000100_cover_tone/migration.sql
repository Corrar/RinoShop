-- cor do alto da capa (ou do logo) de cada foto, para a barra do sistema na página da loja
CREATE TABLE "CoverTone" (
    "key" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoverTone_pkey" PRIMARY KEY ("key")
);
