import type { DraftCheck, DraftInput } from "@/app/painel/produtos/check-actions";
import type { SentGroup } from "@/lib/addons";
import type { Build } from "@/lib/build";
import type { OptionGroup } from "@/lib/cart";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { checkRules } from "@/lib/item-check/rules";
import { suggestMode, type ModeHint } from "@/lib/item-check/suggest";
import { draftOf, fixForm, type ItemDraft, type ItemFix, type ItemVerdict, type ItemWrong } from "@/lib/item-check/types";
import { startQuestions } from "@/lib/quote-questions";
import type { ServiceQuestion } from "@/lib/service-questions";
import { attends, matchService, suggestionMode, type Profession } from "@/lib/trade-fill";
import type { TradePack } from "@/lib/trade-packs";
import { chargeWire, resolveCharge, type ChargeForm, type ChargeWire } from "./form";

/* ==========================================================================
   O conferente dentro do cadastro. Os casos claros são vistos aqui mesmo, sem
   esperar o servidor; só o que deixa dúvida vai para ele (e para a IA).
   Contas puras, sem React.
   ========================================================================== */

/** O item como está na tela, já com as opções completas */
export type FormItem = { name: string; description: string; wire: ChargeWire; rest: OptionGroup[]; questions: ServiceQuestion[]; /** o cliente monta cada um */ build?: Build | null; /** a loja já disse que não quer: não pergunta de novo */ single?: boolean; /** serviço com profissão: o tempo e se há promoção */ minutes?: number | null; promo?: boolean };

/** Os mesmos textos que o formulário manda ao salvar */
export const checkInput = (i: FormItem, id?: string): DraftInput => ({
  ...(id ? { id } : {}),
  name: i.name,
  description: i.description,
  charge: JSON.stringify(i.wire),
  options: JSON.stringify(i.rest),
  questions: JSON.stringify(i.questions),
  ...(i.build ? { build: JSON.stringify(i.build) } : {}),
});

/** O conferente nunca segura a loja: passou disso, salva como está */
export const CHECK_MS = 6_000;

/** Pergunta ao servidor sobre um item duvidoso. null = sem internet, com erro ou fora do prazo: a loja salva normal */
export async function askServer(input: DraftInput, ms = CHECK_MS): Promise<ItemWrong | "ok" | null> {
  try {
    const r = await fetch("/api/conferir-item", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    const { verdict } = (await r.json()) as DraftCheck;
    return verdict.ok ? "ok" : verdict;
  } catch {
    return null;
  }
}

/** Código do conteúdo: o que já foi conferido (ou que a loja mandou salvar assim) não é perguntado de novo */
export const itemKey = (i: FormItem): string => JSON.stringify([i.name.trim(), i.description.trim(), i.wire, i.rest, i.questions, ...(i.build ? [i.build] : []), ...(i.promo === undefined ? [] : [i.minutes ?? null, i.promo])]);

/** Confere na tela. null = tem campo errado, e quem avisa é o salvar */
export function checkHere(i: FormItem, trade: ChargeTrade, pro?: Pick<Profession, "pack" | "consult"> | null): { draft: ItemDraft; verdict: ItemVerdict; doubtful: boolean } | null {
  const r = resolveCharge(i.wire, i.rest);
  if (!r.ok) return null;
  const draft = draftOf({ name: i.name, description: i.description, price: r.price, priceType: r.priceType, measure: r.measure, options: r.options, questions: i.questions, build: i.build, durationMin: i.minutes, promoPrice: i.promo ? 1 : null }, trade, pro);
  if (i.single) delete draft.canBuild;
  return { draft, ...checkRules(draft) };
}

const fold = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");

/** "Arrumar para mim": o conserto nos campos da tela. `ready` = não falta nada, dá para salvar */
export function applyFix(
  now: { form: ChargeForm; /** opções completas */ rest: OptionGroup[]; /** opções como o editor guarda (grupo da loja é só a ligação) */ options: SentGroup[]; questions: ServiceQuestion[]; build?: Build | null; asks?: ServiceQuestion[] },
  fix: ItemFix,
  trade: ChargeTrade,
  name: string,
): { form: ChargeForm; options: SentGroup[]; questions: ServiceQuestion[]; build: Build | null; ready: boolean } {
  const next = fixForm({ form: now.form, rest: now.rest, questions: now.questions, build: now.build ?? null, asks: now.asks }, fix, trade, name);
  const added = next.rest.filter((g) => !now.rest.some((r) => r.id === g.id));
  // grupo aberto e deixado vazio, com o mesmo nome: o novo entra no lugar dele
  const kept = now.options.filter((o) => o.lib || now.rest.some((r) => r.id === o.id) || !added.some((g) => fold(g.name) === fold(o.name)));
  return { form: next.form, options: [...kept, ...added], questions: next.questions, build: next.build ?? null, ready: resolveCharge(chargeWire(next.form, trade), next.rest).ok };
}

/** Pelo nome: o jeito indicado, e se vale avisar quem marcou "Sob orçamento" em algo que tem preço certo */
export function nameHint(name: string, trade: ChargeTrade, chosen: ChargeMode | "course" | null, pack?: TradePack | null, minutes?: number | null): { hint: ModeHint | null; warn: boolean } {
  // o conselho não deixa mostrar preço do atendimento: não há o que escolher. Ração e livro têm preço; nome curto ainda não diz
  if (pack?.careful.quoteOnly && (name.trim().length < 3 || attends(pack, name, { minutes }))) return { hint: { mode: "quote", why: pack.careful.note ?? "Na sua profissão, o preço vai na resposta." }, warn: false };
  const hint = suggestMode(name, trade);
  // a mesma conta do salvar: "Camisetas para formandos" sob orçamento é de propósito
  const claim = chosen === "quote" && hint?.sure && hint.mode !== "from" ? checkRules(draftOf({ name, description: "", price: 0, priceType: "QUOTE", options: [] }, trade)).verdict : null;
  const warn = claim != null && !claim.ok;
  const known = pack ? matchService(pack, name) : null;
  if (!known) return { hint, warn };
  const mode = suggestionMode(known);
  return { hint: { mode, why: "É o jeito mais usado neste serviço.", ...(known.unit ? { unit: known.unit } : {}) }, warn: warn && mode !== "quote" };
}

/** O nome mudou e as perguntas do orçamento ainda são as prontas: as do nome novo. null = fica como está */
export function readyQuestions(now: readonly ServiceQuestion[], trade: ChargeTrade, before: string, name: string, start = (n: string) => startQuestions(trade, n)): ServiceQuestion[] | null {
  const next = start(name);
  const [a, b, c] = [now, start(before), next].map((l) => JSON.stringify(l));
  return a === b && a !== c ? next : null;
}
