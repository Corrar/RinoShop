"use server";

import { z } from "zod";
import { invalid, type ActionResult } from "@/components/painel/action-state";
import { requireMerchant } from "@/lib/auth";
import { localDayKey } from "@/lib/dates";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { addCash, CashError, changeCash, removeCash } from "@/lib/store-cash";
import { cashInput } from "@/lib/store-cash-input";
import { storeZone } from "@/lib/store-zone";

/* Caixa: só o dono da loja (requireMerchant). Quem é da equipe não tem caminho até aqui */

const idSchema = z.string().regex(/^[\w-]{8,40}$/);
const BAD_ID: ActionResult = { ok: false, message: "Não achei esta anotação. Recarregue a página." };

async function run(storeId: string, work: () => Promise<void>): Promise<ActionResult> {
  // dá para passar o caderno do mês inteiro de uma vez
  const turn = await rateLimit(`store-cash:${storeId}`, 300, 60 * 60);
  if (!turn.ok) return { ok: false, message: `Muitas anotações em pouco tempo. Tente de novo ${waitText(turn.retryAfterSec)}.` };
  try {
    await work();
  } catch (e) {
    if (e instanceof CashError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/painel/caixa");
  revalidatePath("/painel");
  return { ok: true };
}

/** `key`: sorteada no aparelho, uma por anotação */
export async function addCashAction(key: unknown, raw: unknown): Promise<ActionResult> {
  const { store } = await requireMerchant();
  const k = idSchema.safeParse(key);
  const p = cashInput(localDayKey(new Date(), storeZone(store.state))).safeParse(raw);
  if (!p.success) return invalid(p.error);
  if (!k.success) return BAD_ID;
  return run(store.id, () => addCash(store.id, p.data, k.data));
}

/** `was`: a anotação como estava na tela */
export async function changeCashAction(id: unknown, raw: unknown, was?: unknown): Promise<ActionResult> {
  const { store } = await requireMerchant();
  const i = idSchema.safeParse(id);
  const input = cashInput(localDayKey(new Date(), storeZone(store.state)));
  const p = input.safeParse(raw);
  const seen = was === undefined ? undefined : input.safeParse(was);
  if (!p.success) return invalid(p.error);
  if (!i.success || seen?.success === false) return BAD_ID;
  return run(store.id, () => changeCash(store.id, i.data, p.data, seen?.data));
}

export async function removeCashAction(id: unknown): Promise<ActionResult> {
  const { store } = await requireMerchant();
  const i = idSchema.safeParse(id);
  if (!i.success) return BAD_ID;
  return run(store.id, () => removeCash(store.id, i.data));
}
