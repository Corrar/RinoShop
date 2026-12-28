import "server-only";
import { db } from "@/lib/db";
import { bagWhere } from "./app-orders";
import { listingStoreWhere } from "@/lib/city";
import { loyaltyRules } from "@/lib/loyalty";
import { heldCardWhere, loyaltyLookSelect, loyaltyStoreSelect, rewardProductSelect, toRewardProduct } from "@/lib/loyalty-server";
import { toCardOffer, type CardOffer } from "@/lib/loyalty-wallet";
import type { ServedCity } from "@/lib/served-cities";
import { activeStaff } from "@/lib/store-team";

/**
 * Lojas da cidade com cartão fidelidade que a pessoa ainda não tem, para a carteira do Perfil. Fica de fora
 * a loja em que ela não juntaria selo: a dela, a que trabalha e a que não recebe pedido pelo app.
 */
export async function getCardOffers(userId: string, city: ServedCity): Promise<CardOffer[]> {
  const rows = await db.store.findMany({
    where: {
      AND: [
        await listingStoreWhere(city),
        {
          loyaltyEnabled: true,
          ownerId: { not: userId },
          staff: { none: { userId, ...activeStaff() } },
          loyaltyCards: { none: { userId, ...heldCardWhere } },
          // a regra de takesAppOrders
          products: { some: bagWhere },
        },
      ],
    },
    orderBy: [{ ratingAvg: "desc" }, { ratingCount: "desc" }, { name: "asc" }],
    take: 60,
    select: { id: true, slug: true, ...loyaltyLookSelect, ...loyaltyStoreSelect, loyaltyRewardProduct: { select: rewardProductSelect } },
  });
  return rows.flatMap((s) => {
    const p = s.loyaltyRewardProduct;
    return toCardOffer({ store: s, rules: loyaltyRules(s), product: p && p.storeId === s.id ? toRewardProduct(p) : null }) ?? [];
  });
}
