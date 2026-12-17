"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { applyLowerGoal, getRewardProduct } from "@/lib/loyalty-server";
import { loyaltySettingsSchema } from "@/lib/loyalty-settings";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { inBackground, syncWalletStore } from "@/lib/google-wallet-sync";

export async function saveLoyalty(_: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const parsed = loyaltySettingsSchema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const enabled = checked(fd, "enabled");
  const v = parsed.data;
  if (v.rewardType === "PRODUCT") {
    const product = await getRewardProduct(store.id, v.rewardProductId);
    if (!product?.usable)
      return {
        ok: false,
        errors: { rewardProductId: ["Esse produto não pode ser prêmio: precisa estar disponível e ter preço fechado."] },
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
      },
    });
    if (v.goal < store.loyaltyGoal) await applyLowerGoal(tx, store.id, v.goal);
  });

  // cartões salvos na Carteira do Google mudam junto (regra, visual, pausa)
  const storeId = store.id;
  inBackground(() => syncWalletStore(storeId));
  revalidatePath("/painel/fidelidade");
  revalidatePath(`/loja/${store.slug}`);
  const was = store.loyaltyEnabled;
  return {
    ok: true,
    message: enabled
      ? was
        ? "Cartão fidelidade atualizado. Os selos de quem já compra continuam valendo."
        : "Cartão fidelidade ligado! Ele já aparece na sua página."
      : "Cartão pausado. Os clientes não ganham selos novos, mas os prêmios já ganhos continuam valendo.",
  };
}
