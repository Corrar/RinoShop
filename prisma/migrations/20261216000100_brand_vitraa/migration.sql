-- Nome do software: Vitraa. Muda o padrão e troca só os nomes antigos de fábrica
-- (PedeRino / RinoShop); um nome que o admin tenha escolhido diferente fica como está.
ALTER TABLE "Settings" ALTER COLUMN "platformName" SET DEFAULT 'Vitraa';
UPDATE "Settings" SET "platformName" = 'Vitraa' WHERE "platformName" IN ('PedeRino', 'RinoShop');
