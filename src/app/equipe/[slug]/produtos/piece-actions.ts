"use server";

import { getCurrentUser } from "@/lib/auth";
import { memberOf } from "@/lib/staff";
import { isFashion, type VariantKey } from "@/lib/variants";
import { sellAtCounter, undoCounterSale, type CounterRefused } from "@/lib/variants-server";

/* "Vendi" da página da equipe: o mesmo do painel, só na loja em que a pessoa é atendente */

const NO_ACCESS: CounterRefused = { ok: false, code: "NOT_FOUND", message: "Você não tem mais acesso a esta loja." };

async function shopOf(slug: string) {
  const user = await getCurrentUser();
  const m = user && (await memberOf(user.id, String(slug), "ATTENDANT"));
  // nas outras lojas a quantidade é só com o dono
  return m && isFashion(m.store) ? { id: m.store.id, slug: m.store.slug } : null;
}

/** `key` null = tamanho único */
export async function sellStaffPiece(slug: string, productId: string, key: VariantKey | null) {
  const shop = await shopOf(slug);
  if (!shop) return NO_ACCESS;
  const r = await sellAtCounter(shop, productId, key);
  return !r.ok && r.code === "NO_QTY" ? { ...r, message: "Peça ao dono da loja para informar a quantidade." } : r;
}

export async function undoStaffPiece(slug: string, productId: string, key: VariantKey | null, sale: string) {
  const shop = await shopOf(slug);
  return shop ? undoCounterSale(shop, productId, key, sale) : NO_ACCESS;
}
