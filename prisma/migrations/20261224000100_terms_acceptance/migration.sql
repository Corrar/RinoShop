-- Registro do aceite dos termos de uso e da política de privacidade
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "Store" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "Store" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "Order" ADD COLUMN "termsVersion" TEXT;
