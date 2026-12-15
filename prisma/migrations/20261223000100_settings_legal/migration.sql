-- Responsável legal exibido nos termos de uso e na política de privacidade
ALTER TABLE "Settings" ADD COLUMN "legalName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Settings" ADD COLUMN "legalDocument" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Settings" ADD COLUMN "legalCity" TEXT NOT NULL DEFAULT '';
