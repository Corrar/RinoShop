import "server-only";
import type { Prisma } from "@prisma/client";
import { parseComboItems } from "@/lib/combo";
import { db } from "@/lib/db";

/* O que impede um produto de mudar de jeito de cobrar. Usado ao salvar o item e ao arrumar pela conferência. */

/** Este produto vem dentro de algum combo da loja? */
export async function inOtherCombo(storeId: string, productId: string, tx: Pick<Prisma.TransactionClient, "product"> = db) {
  const combos = await tx.product.findMany({ where: { storeId, NOT: { comboItems: { equals: [] } } }, select: { comboItems: true } });
  return combos.some((c) => parseComboItems(c.comboItems).some((i) => i.productId === productId));
}

/** Este produto é o prêmio do cartão fidelidade? */
export const isReward = (s: { loyaltyEnabled: boolean; loyaltyRewardType: string; loyaltyRewardProductId: string | null }, productId: string) =>
  s.loyaltyEnabled && s.loyaltyRewardType === "PRODUCT" && s.loyaltyRewardProductId === productId;
