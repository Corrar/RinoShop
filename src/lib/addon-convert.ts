import type { ConvertInput } from "./addon-import-server";
import { suspectsKey, type SuspectProduct, type SuspectSet } from "./addon-suspects";
import { checkAddonGroup, namesText, sameName } from "./addons";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, parseOptionGroups } from "./cart";
import { money } from "./format";
import type { GroupChange } from "./product-photo/groups";

/* ==========================================================================
   A janela "Transformar em adicionais" (components/painel/addons/convert.tsx):
   um conjunto por vez, com o que está marcado, o nome, a regra e em quais itens
   vale. Regras puras; quem acha é lib/addon-suspects.ts e quem grava confere tudo.
   ========================================================================== */

/** "Agora não": guarda Suspects.key neste aparelho. Cookie para a página já vir sem o aviso, sem piscar */
export const NOT_ADDONS_COOKIE = "vitraa_adic_nao";

/** Item da loja que pode receber o grupo */
export type ConvertItem = { id: string; name: string; section: string; /** posição no cardápio */ sortOrder: number; emoji: string; imageUrl: string | null; available: boolean; /** já tem 8 grupos */ full: boolean; /** nomes dos grupos que ele já tem */ groups: string[] };
export const convertItem = (p: SuspectProduct & { imageUrl: string | null; available: boolean }, sortOrder: number, emoji: string): ConvertItem => {
  const groups = parseOptionGroups(p.options);
  return { id: p.id, name: p.name, section: p.section, sortOrder, emoji, imageUrl: p.imageUrl, available: p.available, full: groups.length >= MAX_OPTION_GROUPS, groups: groups.map((g) => g.name) };
};

/** O que a pessoa escolheu para um conjunto */
export type ConvertStep = { picked: string[]; name: string; min: number; max: number; targets: string[] };
export const startStep = (s: SuspectSet): ConvertStep => ({ picked: s.strong ? s.items.map((i) => i.id) : [], name: s.name, min: 0, max: MAX_OPTION_CHOICES, targets: s.targets });

/** Itens que podem receber: tudo o que não está nos conjuntos (o que foi desmarcado também não: "Adicional ovo" não recebe adicional) */
export function receivers(items: readonly ConvertItem[], sets: readonly SuspectSet[]): ConvertItem[] {
  const out = new Set(sets.flatMap((s) => s.items.map((x) => x.id)));
  return items.filter((p) => !out.has(p.id));
}

/** Sem o preço: vale o do produto na hora de gravar, que pode ter mudado em outro aparelho com a janela aberta */
export function convertInput(set: SuspectSet, step: ConvertStep, items: readonly ConvertItem[]): ConvertInput {
  const picked = new Set(step.picked);
  return {
    name: step.name,
    min: step.min,
    max: step.max,
    choices: set.items.flatMap((i) => (picked.has(i.id) ? [{ productId: i.id, name: i.name }] : [])),
    targets: items.flatMap((p) => (step.targets.includes(p.id) && !p.full ? [p.id] : [])),
  };
}

/** O que falta, sem ir ao servidor. `field`: "targets" ou os de checkAddonGroup */
export function stepIssue(input: ConvertInput): { field: string; message: string } | null {
  if (!input.targets.length) return { field: "targets", message: "Marque em quais itens valem." };
  const c = checkAddonGroup({ ...input, choices: input.choices.map((x) => ({ ...x, price: x.price ?? 0 })) });
  return c.ok ? null : { field: c.field, message: c.message };
}

/** Itens marcados que já têm um grupo com esse nome: outro igual não entra neles */
export const twinItems = (items: readonly ConvertItem[], targets: readonly string[], name: string) => items.filter((p) => targets.includes(p.id) && p.groups.some((g) => sameName(g, name)));

/** Chave do que a loja viu e não transformou: não oferecer de novo. null = não sobrou nada */
export function leftKey(sets: readonly SuspectSet[], converted: ReadonlySet<string>): string | null {
  const left = sets.flatMap((s) => (s.strong ? s.items.map((i) => i.id) : [])).filter((id) => !converted.has(id));
  return left.length ? suspectsKey(left) : null;
}

/** "Entra Ovo. Bacon passa de R$ 3,00 para R$ 4,00, também nos 8 itens de hoje." `items` = quantos usam o grupo hoje */
export function changeText({ prices, added }: GroupChange, items: number): string {
  const [first, ...more] = prices;
  return [
    added.length ? `${added.length === 1 ? "Entra" : "Entram"} ${namesText(added.map((a) => a.name))}.` : "",
    first ? `${first.name} passa de ${money(first.from)} para ${money(first.to)}${more.length ? ` e mais ${more.length === 1 ? "1 preço muda" : `${more.length} preços mudam`}` : ""}${items ? `, também ${items === 1 ? "no item" : `nos ${items} itens`} de hoje` : ""}.` : "",
  ].filter(Boolean).join(" ");
}
