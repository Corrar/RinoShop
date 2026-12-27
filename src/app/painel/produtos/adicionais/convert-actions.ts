"use server";

import { revalidatePath } from "@/lib/public-cache";
import { AskGroups, convertToAddons, undoConvert, type ConvertInput, type GroupQuestion } from "@/lib/addon-import-server";
import { itemsText, namesText } from "@/lib/addons";
import { addonsChanged } from "@/lib/addons-refresh";
import { AddonError, type AddonView } from "@/lib/addons-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";

/* "Estes 12 itens parecem adicionais · Transformar em adicionais" (lib/addon-suspects.ts acha; aqui grava). */

/** ASK: pergunte com `ask` (atualizar o da loja ou criar outro) e mande de novo com `into`; CONFIRM: mande com `sure`; CHANGED: recarregue */
export type ConvertResult =
  | { ok: true; message: string; group?: AddonView; /** mande em undoTransform; null = sem "Desfazer" */ undo?: string | null; /** o que não deu para desfazer (undoTransform) */ left?: string[] }
  | { ok: false; message: string; code?: "ASK" | "CONFIRM" | "CHANGED"; field?: string; ask?: GroupQuestion };

async function run(work: (store: { id: string; slug: string }) => Promise<Extract<ConvertResult, { ok: true }> & { back?: string[] }>): Promise<ConvertResult> {
  const { store } = await requireMerchant();
  try {
    const { back, ...done } = await work(store);
    addonsChanged(store.slug, back);
    // a lista da foto compara com os produtos da loja
    revalidatePath("/painel/produtos/foto");
    return done;
  } catch (e) {
    if (e instanceof AskGroups) return { ok: false, code: "ASK", message: e.message, ask: e.ask[0] };
    if (e instanceof AddonError) return { ok: false, message: e.message, ...e.extra };
    throw e;
  }
}

/** Os produtos marcados viram escolhas de um grupo, ligado aos itens de `targets`, e saem da lista de produtos */
export async function transformProducts(input: ConvertInput): Promise<ConvertResult> {
  return run(async ({ id }) => {
    const r = await convertToAddons(id, input);
    const n = r.group.productIds.length;
    const message = [
      `Pronto: ${r.removed ? `${r.removed === 1 ? "1 produto virou adicional" : `${r.removed} produtos viraram adicionais`} em “${r.group.name}”` : `“${r.group.name}” já está salvo`}, que vale em ${itemsText(n)}.`,
      ...(r.full.length ? [`Não coube em ${namesText(r.full)}: cada item aceita até 8 grupos.`] : []),
      ...(r.own.length ? [`Não entrou em ${namesText(r.own)}: já ${r.own.length === 1 ? "tem" : "têm"} um grupo com esse nome.`] : []),
    ].join(" ");
    return { ok: true, message, group: r.group, undo: r.undo, back: r.group.back };
  });
}

/** "Desfazer": os produtos voltam como eram e o grupo também. Vários de uma vez vão na ordem em que foram feitos */
export async function undoTransform(tokens: string | string[]): Promise<ConvertResult> {
  return run(async ({ id }) => {
    const r = await undoConvert(id, tokens, (await getStoreLimits(id)).maxProducts);
    return { ok: true, message: `Desfeito: ${r.products === 1 ? "1 produto voltou" : `${r.products} produtos voltaram`}.${r.why ? ` ${r.why}` : ""}`, ...(r.left.length ? { left: r.left } : {}), back: r.back };
  });
}
