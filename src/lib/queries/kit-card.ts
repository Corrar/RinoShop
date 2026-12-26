import "server-only";
import { money } from "@/lib/format";
import { loyaltyRules } from "@/lib/loyalty";
import { isHexColor } from "@/lib/loyalty-look";
import { getRewardProduct } from "@/lib/loyalty-server";
import { kitCardCopy } from "@/lib/promo-kit";
import { storeTakesAppOrders } from "@/lib/queries/app-orders";

/** Dados do cartaz do cartão fidelidade pela regra de agora (null = desligado, prêmio fora do ar ou loja que não recebe pedido pelo app) */
export async function getKitCard(store: Parameters<typeof loyaltyRules>[0] & { id: string; brandColor: string; loyaltyCardColor: string | null }) {
  const rules = loyaltyRules(store);
  if (!rules.enabled) return null;
  if (!(await storeTakesAppOrders(store.id))) return null;
  const product = rules.rewardType === "PRODUCT" ? await getRewardProduct(store.id, rules.rewardProductId) : null;
  // esgotado ou pausado: o cartaz prometeria um prêmio que a sacola não entrega
  if (rules.rewardType === "PRODUCT" && !product?.usable) return null;
  const copy = kitCardCopy(rules, product, money);
  return copy && { ...copy, goal: rules.goal, color: isHexColor(store.loyaltyCardColor) ? store.loyaltyCardColor : store.brandColor };
}
