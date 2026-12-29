"use server";

import { resolveCharge } from "@/components/painel/charge/form";
import { readWire } from "@/components/painel/charge/wire-schema";
import { requireMerchant } from "@/lib/auth";
import { parseOptionGroups } from "@/lib/cart";
import { chargeTrade } from "@/lib/charge-mode";
import { applyFix, checkDraft, checkMenuPart, markKeep, undoFix, type FixResult, type MenuCheck } from "@/lib/item-check/server";
import { OK, draftOf, itemLook, lookAfter, type ItemAnswers, type ItemLook, type ItemVerdict } from "@/lib/item-check/types";
import { PRODUCT_DESCRIPTION_MAX } from "@/lib/multiline";
import { revalidatePath } from "@/lib/public-cache";

/* O Conferente visto pelo painel. Tudo vale só para a loja da sessão. */

/** O item como está no cadastro: os mesmos textos que o formulário manda ao salvar */
export type DraftInput = {
  /** item que já existe */
  id?: string;
  name: string;
  description: string;
  /** o campo `charge` (JSON de chargeWire) */
  charge: string;
  /** o campo `options` (JSON dos outros grupos) */
  options: string;
  /** o campo `questions` (JSON); "[]" quando não há */
  questions: string;
  /** o campo `build` (JSON), quando o cliente monta cada um */
  build?: string;
};
/** `before` e `after` só vêm quando o veredito não é ok */
export type DraftCheck = { verdict: ItemVerdict; before?: ItemLook; after?: ItemLook };

const json = (v: unknown): unknown => {
  if (typeof v !== "string" || v.length > 40_000) return undefined;
  try {
    return JSON.parse(v || "[]");
  } catch {
    return undefined;
  }
};

/** Confere antes de salvar. Responde em até uns 6 s; qualquer problema é "ok" e a loja salva normal */
export async function checkItemDraft(input: DraftInput): Promise<DraftCheck> {
  const { store } = await requireMerchant();
  try {
    const wire = readWire(typeof input?.charge === "string" ? input.charge : null);
    const [options, questions] = [json(input?.options), json(input?.questions)];
    // com campo errado, quem avisa é o salvar
    if (!wire || !Array.isArray(options) || !Array.isArray(questions) || typeof input.name !== "string" || typeof input.description !== "string") return { verdict: OK };
    const charge = resolveCharge(wire, parseOptionGroups(options));
    if (!charge.ok) return { verdict: OK };
    const trade = chargeTrade({ ...store, categorySlug: store.category?.slug });
    const draft = draftOf(
      { name: input.name.slice(0, 80), description: input.description.slice(0, PRODUCT_DESCRIPTION_MAX), price: charge.price, priceType: charge.priceType, measure: charge.measure, options: charge.options, questions, build: input.build ? json(input.build) : null },
      trade,
    );
    const verdict = await checkDraft(store, draft, typeof input.id === "string" && input.id ? input.id : undefined);
    return verdict.ok ? { verdict } : { verdict, before: itemLook(draft), after: lookAfter(draft, verdict.fix) };
  } catch (e) {
    console.error("[item-check] conferência antes de salvar", e);
    return { verdict: OK };
  }
}

function refresh(slug: string) {
  for (const path of ["/painel/produtos", "/painel/produtos/conferir", "/painel/produtos/adicionais", "/painel", `/loja/${slug}`]) revalidatePath(path);
}

/** Avalia mais uma parte do cardápio (até 20 itens). Repita enquanto `pending` > 0 e `failed` for false */
export async function checkMenu(): Promise<MenuCheck> {
  const { store } = await requireMerchant();
  return checkMenuPart(store);
}

/** "Arrumar": `digest` é o de ItemCheckView; `answers` só com o que a loja digitou */
export async function applyItemFix(id: string, digest: string, answers: ItemAnswers): Promise<FixResult> {
  const { store } = await requireMerchant();
  const clean = Object.fromEntries(Object.entries(answers && typeof answers === "object" ? answers : {}).filter((e): e is [string, string] => typeof e[1] === "string").slice(0, 20).map(([k, v]) => [k, v.slice(0, 2_000)]));
  const r = await applyFix(store, String(id), String(digest), clean);
  if (r.ok) refresh(store.slug);
  return r;
}

/** "Desfazer" */
export async function undoItemFix(id: string): Promise<FixResult> {
  const { store } = await requireMerchant();
  const r = await undoFix(store, String(id));
  if (r.ok) refresh(store.slug);
  return r;
}

/** "Está certo assim": não avisa de novo até o item mudar */
export async function keepItem(id: string, digest: string): Promise<FixResult> {
  const { store } = await requireMerchant();
  if (!(await markKeep(store, String(id), String(digest)))) return { ok: false, message: "Este item mudou. Atualize a página e confira de novo." };
  revalidatePath("/painel/produtos");
  revalidatePath("/painel/produtos/conferir");
  return { ok: true };
}
