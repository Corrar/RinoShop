import { money } from "@/lib/format";
import { durationText } from "@/lib/service-questions";
import { verdictOf } from "./build";
import type { ItemDraft, ItemWrong } from "./types";

/** preço que ninguém cobra de verdade num trabalho: a loja só preencheu o campo */
export const SYMBOLIC = 100;

/* O que a profissão da loja pede do item (d.care): cada aviso com um conserto de um toque. */

const wrong = (v: Omit<ItemWrong, "ok" | "asks" | "confidence"> & Partial<ItemWrong>): ItemWrong => ({ ok: false, asks: [], confidence: "high", ...v });
const toQuote = (d: ItemDraft, reason: string, confidence: "high" | "medium" = "high"): ItemWrong | null => {
  // sabor ou quantidade com preço é trabalho da loja: não apaga
  const v = verdictOf(d, { mode: "quote", reason, confidence });
  return v.ok ? null : v;
};

/** Profissão que não pode mostrar preço: sob orçamento e sem valor de referência */
export const quoteOnlyVerdict = (d: ItemDraft): ItemWrong | null => (d.mode === "quote" && d.price <= 0 ? null : toQuote(d, `${d.care!.quoteOnly} Sob orçamento, a pessoa pede e você responde.`));

export function careVerdict(d: ItemDraft): ItemWrong | null {
  const c = d.care;
  if (!c) return null;
  if (c.noPromo) return wrong({ reason: c.noPromo, fix: { mode: d.mode, noPromo: true } });
  if (c.consult && (d.mode === "fixed" || d.mode === "from") && !d.flavors && d.price > c.consult)
    return wrong({ reason: `O retorno está mais caro que a sua consulta, que custa ${money(c.consult)}.`, fix: { mode: d.mode }, asks: [{ key: "price", label: "Qual é o preço do retorno?", kind: "money", required: true }] });
  // com preço de verdade a loja já decidiu: a dica fica só em "Como você cobra?"
  if (c.usual === "quote" && d.mode === "fixed" && d.price > 0 && d.price <= SYMBOLIC) {
    const v = toQuote(d, "Este serviço costuma mudar de um pedido para outro. Sob orçamento, o cliente conta o que precisa e você manda o preço.", "medium");
    if (v) return v;
  }
  if (c.minutes) return wrong({ reason: `Falta o tempo deste atendimento. Na sua profissão, costuma levar ${durationText(c.minutes).replace("≈ ", "")}.`, fix: { mode: d.mode, durationMin: c.minutes } });
  return null;
}
