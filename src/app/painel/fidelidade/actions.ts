"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { applyLowerGoal, getRewardProduct } from "@/lib/loyalty-server";
import { loyaltySettingsSchema } from "@/lib/loyalty-settings";
import { gpsPinFor, STORE_SPOT_MAX_M } from "@/lib/store-location";
import { checked, formToObject, invalid, type ActionResult, type ActionState } from "@/components/painel/action-state";
import { inBackground, syncWalletPlace } from "@/lib/google-wallet-sync";

export async function saveLoyalty(_: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const enabled = checked(fd, "enabled");
  const raw = formToObject(fd);
  // pausar com o produto do prêmio apagado: não exige escolher outro só para pausar
  const pausingWithoutPrize = !enabled && raw.rewardType === "PRODUCT" && !raw.rewardProductId;
  const parsed = loyaltySettingsSchema.safeParse(pausingWithoutPrize ? { ...raw, rewardProductId: "-" } : raw);
  if (!parsed.success) return invalid(parsed.error);
  const v = pausingWithoutPrize ? { ...parsed.data, rewardProductId: null } : parsed.data;
  // o produto que já era o prêmio (mesmo fora do ar agora) não trava o resto: o aviso no topo do painel
  // continua pedindo outro; só um produto NOVO precisa poder ser prêmio
  const unchanged = v.rewardProductId != null && v.rewardProductId === store.loyaltyRewardProductId;
  if (v.rewardType === "PRODUCT" && !pausingWithoutPrize && !unchanged) {
    const product = await getRewardProduct(store.id, v.rewardProductId);
    if (!product?.usable)
      return {
        ok: false,
        errors: { rewardProductId: ["Esse produto não pode ser prêmio: precisa estar disponível, ter preço fechado e não ser vendido por kg ou por quantidade."] },
      };
  }

  await db.$transaction(async (tx) => {
    await tx.store.update({
      where: { id: store.id },
      data: {
        loyaltyEnabled: enabled,
        loyaltyGoal: v.goal,
        loyaltyRewardType: v.rewardType,
        // valores dos outros tipos ficam como estão: voltar para eles não perde o que foi escolhido
        ...(v.rewardPercent != null && { loyaltyRewardPercent: v.rewardPercent }),
        ...(v.rewardAmount != null && { loyaltyRewardAmount: v.rewardAmount }),
        ...(v.rewardProductId != null && { loyaltyRewardProductId: v.rewardProductId }),
        loyaltyMaxDiscount: v.maxDiscount && v.maxDiscount > 0 ? v.maxDiscount : null,
        loyaltyMinOrder: v.minOrder && v.minOrder > 0 ? v.minOrder : null,
        loyaltyCardStyle: v.cardStyle,
        loyaltyCardColor: v.cardColor && v.cardColor !== store.brandColor.toUpperCase() ? v.cardColor : null,
        loyaltyStampIcon: v.stampIcon,
        loyaltyCardName: v.cardName,
        // tela antiga aberta não manda este campo: fica como está
        ...(raw.reviewStampShown && { loyaltyReviewStamp: checked(fd, "reviewStamp") }),
      },
    });
    if (v.goal < store.loyaltyGoal) await applyLowerGoal(tx, store.id, v.goal);
  });

  // cartões salvos na Carteira do Google mudam junto (regra, visual, pausa)
  const storeId = store.id;
  inBackground(() => syncWalletPlace(storeId));
  revalidatePath("/painel/fidelidade");
  revalidatePath(`/loja/${store.slug}`);
  const was = store.loyaltyEnabled;
  return {
    ok: true,
    message: enabled
      ? was
        ? "Cartão fidelidade atualizado. Os selos de quem já compra continuam valendo."
        : store.status === "ACTIVE"
          ? "Cartão fidelidade ligado! Ele já aparece na sua página."
          : "Cartão fidelidade ligado! Ele aparece na sua página quando a loja estiver no ar."
      : "Cartão pausado. Os clientes não ganham selos novos, mas os prêmios já ganhos continuam valendo.",
  };
}

/** "Estou na loja": o GPS do lojista vira o ponto da loja no mapa e no aviso da Carteira do Google */
export async function markStoreSpot(lat: number, lng: number, accuracy: number): Promise<ActionResult> {
  const { store } = await requireMerchant();
  if (!store.address.trim()) return { ok: false, message: "Preencha o endereço em Minha loja antes de marcar o ponto." };
  if (!(accuracy <= STORE_SPOT_MAX_M))
    return { ok: false, message: "O sinal do GPS está fraco agora. Chegue perto da porta ou de uma janela e tente de novo." };
  const pin = gpsPinFor(lat, lng, store.city, store.state);
  if (!pin) return { ok: false, message: `Esse ponto fica longe de ${store.city}. Faça isto quando estiver na loja.` };
  const storeId = store.id;
  await db.store.update({ where: { id: storeId }, data: { latitude: pin.lat, longitude: pin.lng, geocodedAt: new Date() } });
  inBackground(() => syncWalletPlace(storeId));
  revalidatePath("/painel/fidelidade");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: "Ponto da loja marcado." };
}
