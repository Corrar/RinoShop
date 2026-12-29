-- Pausa de quem entrega, vista pelas lojas em que trabalha. Só acrescenta
CREATE TABLE "RiderBreak" (
    "userId" TEXT NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    "open" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RiderBreak_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "RiderBreak" ADD CONSTRAINT "RiderBreak_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
