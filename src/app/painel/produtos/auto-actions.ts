"use server";

import { STORE_BUSY } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { isTooBusy } from "@/lib/lock-retry";
import { keep } from "@/lib/piece-agent/auto";
import { updateAgent } from "@/lib/piece-agent/auto-server";
import { undoCuts } from "@/lib/piece-agent/moves-server";
import { CUTS, type Cut, type MovesDone, type PieceAgent } from "@/lib/piece-agent/types";
import { revalidatePath } from "@/lib/public-cache";
import { isFashion } from "@/lib/variants";

/* "Fazer isso sozinho toda semana": ligar, desligar e desfazer o que o automático baixou */

const ONLY_FASHION = "Isto é só para lojas de roupa e calçado.";

/** peças numa lista de desmarcadas; a folha mostra até 60 */
const MAX_SKIPPED = 200;

/** Liga ou desliga, com o desconto. `skipped` = as que a pessoa desmarcou na folha: o automático não mexe nelas */
export async function saveAuto(on: boolean, pct: Cut, skipped?: string[]): Promise<{ ok: boolean; message?: string }> {
  const { store } = await requireMerchant();
  if (!isFashion(store)) return { ok: false, message: ONLY_FASHION };
  if (typeof on !== "boolean" || !CUTS.includes(pct)) return { ok: false, message: "Escolha o desconto de novo." };
  try {
    const sent = Array.isArray(skipped) ? skipped.filter((id) => typeof id === "string").slice(0, MAX_SKIPPED) : [];
    const mine = sent.length ? await db.product.findMany({ where: { storeId: store.id, id: { in: sent } }, select: { id: true } }) : [];
    // a semana conta de quando ligou; trocar o desconto não recomeça
    await updateAgent(store.id, (a) => ({
      ...a,
      auto: !on ? { on, pct } : a.auto.on ? { ...a.auto, pct } : { on, pct, since: new Date().toISOString() },
      kept: keep(a.kept, mine.map((p) => p.id)),
    }));
  } catch (e) {
    if (isTooBusy(e)) return { ok: false, message: STORE_BUSY };
    throw e;
  }
  revalidatePath("/painel/produtos");
  return { ok: true };
}

/** Tira o desconto das que ainda estão com o preço do automático. As da última vez ficam fora dele daqui para a frente */
export async function undoAuto(): Promise<MovesDone> {
  const { store } = await requireMerchant();
  const no = (message: string): MovesDone => ({ ok: false, message, done: [], failed: [], undo: null });
  if (!isFashion(store)) return no(ONLY_FASHION);
  try {
    // primeiro guarda que ele não mexe mais nelas; a lista só sai depois dos preços: se cair no meio, tocar de novo termina
    let last: PieceAgent["last"] = null;
    await updateAgent(store.id, (a) => {
      last = a.last;
      return a.last?.items.length ? { ...a, kept: keep(a.kept, a.last.items.map((i) => i.id)) } : null;
    });
    const { at, items } = (last as PieceAgent["last"]) ?? { at: "", items: [] };
    const back = await undoCuts({ id: store.id, slug: store.slug }, items);
    if (items.length) await updateAgent(store.id, (a) => (a.last?.at === at ? { ...a, last: { at, items: [] } } : null));
    revalidatePath("/painel/produtos");
    return { ok: true, done: back.map((id) => ({ id })), failed: [], undo: null };
  } catch (e) {
    if (isTooBusy(e)) return no(STORE_BUSY);
    throw e;
  }
}
