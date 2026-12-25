-- o Google confirmou que o cartão está na Carteira do cliente (o botão vira "Salvo")
ALTER TABLE "LoyaltyCard" ADD COLUMN "walletSavedAt" TIMESTAMP(3);
