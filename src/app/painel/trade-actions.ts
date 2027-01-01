"use server";

import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { cleanPack, PACKS, tradeFits } from "@/lib/trade-packs";

/**
 * "Você trabalha com barbearia?" Sim. Grava como Minha loja (loja/actions.ts): a profissão e o ramo dela. Só em quem ainda
 * não tem profissão, para um toque atrasado não trocar a que a pessoa escolheu em outra tela.
 */
export async function confirmTrade(key: string): Promise<{ ok: boolean; message?: string }> {
  const { store } = await requireMerchant();
  const picked = cleanPack(key);
  const extra = store.extraCategoryId ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null;
  if (!picked || !(store.offersServices || tradeFits(picked, [store.category.slug, extra?.slug]))) return { ok: false, message: "Escolha a sua profissão em Minha loja." };
  await db.store.updateMany({ where: { id: store.id, OR: [{ trade: null }, { trade: "" }] }, data: { trade: picked, serviceKind: PACKS[picked].kind } });
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  revalidatePath("/");
  return { ok: true };
}
