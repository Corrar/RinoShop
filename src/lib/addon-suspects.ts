import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, parseOptionGroups } from "./cart";
import { isDrink } from "./home-shelves";
import { parseMeasure } from "./measure";
import { cleanPriceType } from "./price-type";
import { normalize } from "./utils";
import type { StoreKind } from "./verticals";

/* ==========================================================================
   Adicionais cadastrados como produto ("Adicional bacon", seção "Adicionais"):
   acha os que parecem, para a loja transformar em grupo. Só sugere, e só com
   sinal forte (a palavra na seção ou no nome). Regra pura: tela e servidor.
   ========================================================================== */

/** "Adicional de bacon" e "Bacon (adicional)" viram "Bacon": dentro do grupo a palavra só repete */
export function plainAddonName(name: string): string {
  const all = name.replace(/\s+/g, " ").trim();
  const s = all
    .replace(/^(?:\+\s*|(?:adiciona(?:l|is)|acr[eé]scimos?)(?:\s*[:–-]\s*|\s+)(?:d[eoa]s?\s+)?|extra\s+d[eoa]s?\s+)/i, "")
    .replace(/\s*[(–-]\s*(?:adicional|acr[eé]scimo|extra)\s*\)?$|\s+adicional$/i, "")
    .trim();
  return s.length < 2 ? all : s[0].toUpperCase() + s.slice(1);
}
/** Para comparar: sem "Adicional", acento, maiúscula nem pontuação */
export const addonKey = (name: string) => normalize(plainAddonName(name));

const NAME = /^(adiciona(l|is)|acrescimos?|extra d[eoa]s?) \S|\S (adicional|acrescimo)$/;
const SECTION = /\b(adiciona(l|is)|acrescimos?)\b/;
/** só na comida: "Extras" e "Bordas" de outra loja podem ser produto de verdade. Borda e turbine só como título: "Pizzas de borda" são pizzas */
const FOOD_SECTION = /\bextras?\b|^((escolha|adicione|sabor(es)?|tipos?|opcoes|para) ((a|o|sua|de|da) )*)?(bordas?|turbin\w*)\b/;
/** "Pizzas com borda recheada" são pizzas: vale o que vem antes do "com" */
const titleOf = (section: string) => normalize(section).replace(/ (com|sem) .*$/, "");
/** pode ser adicional ou porção: só aparece ao lado de um sinal forte, e desmarcado */
const MAYBE_SECTION = /\b(complementos?|proteinas?|molhos?|queijos?|cremes?|coberturas?|caldas?|recheios?|toppings?)\b/;
const DRINK_SECTION = /^(bebidas?|sucos?|refrigerantes?|cervejas?|drinks?|aguas?|vinhos?)\b(?!.* e (?!bebida|suco|refri|cerveja|drink|agua|vinho|vitamina|energetico))/;

type Named = { name: string; section: string };
/** A seção ou o nome diz que é adicional? Vale para produto da loja e para linha lida da foto */
export function looksLikeAddon(p: Named, kind: StoreKind = "food"): boolean {
  const section = titleOf(p.section);
  return NAME.test(normalize(p.name)) || ((SECTION.test(section) || (kind === "food" && FOOD_SECTION.test(section))) && !isDrink(p));
}

export type SuspectProduct = Named & {
  id: string;
  price: number;
  promoPrice?: number | null;
  priceType?: string | null;
  measure?: unknown;
  options?: unknown;
  comboItems?: unknown;
  durationMin?: number | null;
  course?: unknown;
};
/** O que o produto vira dentro do grupo */
export type SuspectItem = { id: string; /** como está na loja */ product: string; /** como fica no grupo */ name: string; /** centavos que o cliente paga hoje */ price: number; minutes?: number };
export type SuspectSet = {
  key: string;
  /** nome sugerido para o grupo */
  name: string;
  section: string;
  /** false = "e estes também?": mostre desmarcado */
  strong: boolean;
  items: SuspectItem[];
  /** itens em que faz sentido valer (sem bebida); a loja confere */
  targets: string[];
};
export type Suspects = { sets: SuspectSet[]; /** quantos com sinal forte: "Estes 12 itens parecem adicionais" */ total: number; /** muda quando aparece outro: guarde no "Agora não" */ key: string };

/** Vira escolha de um grupo? Preço por kg, sob orçamento, curso, combo e item com escolhas próprias não cabem numa linha só */
export const canBeChoice = (p: Omit<SuspectProduct, "id">) =>
  p.course == null && cleanPriceType(p.priceType) !== "QUOTE" && !parseMeasure(p.measure) && !parseOptionGroups(p.options).length && !(Array.isArray(p.comboItems) && p.comboItems.length);

const paid = (p: SuspectProduct) => (p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : p.price);
/** O produto como escolha do grupo */
export const asChoice = (p: SuspectProduct): SuspectItem => ({
  id: p.id,
  product: p.name,
  // sem deixar meio emoji no corte
  name: plainAddonName(p.name).slice(0, 60).replace(/\p{Surrogate}/gu, "").trim(),
  price: paid(p),
  ...(p.durationMin && p.durationMin % 15 === 0 && p.durationMin <= 240 ? { minutes: p.durationMin } : {}),
});
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** Os produtos da loja que parecem adicionais, por seção (na ordem dada). null = nada com sinal forte, ou não sobra item para receber */
export function addonSuspects(products: readonly SuspectProduct[], kind: StoreKind): Suspects | null {
  let strong = products.filter((p) => canBeChoice(p) && looksLikeAddon(p, kind));
  const usual = middle(products.filter((p) => !strong.includes(p) && !isDrink(p) && !MAYBE_SECTION.test(normalize(p.section))).map(paid));
  // "Extras" ou "Borda recheada" com preço de prato é prato
  strong = strong.filter((p) => SECTION.test(titleOf(p.section)) || NAME.test(normalize(p.name)) || paid(p) <= usual / 2);
  if (!strong.length) return null;
  const top = Math.max(...strong.map(paid));
  const maybe = kind === "food" ? bySection(products.filter((p) => !strong.includes(p) && MAYBE_SECTION.test(normalize(p.section)))).filter((list) => list.every((p) => canBeChoice(p) && paid(p) <= top * 1.5)) : [];
  const out = new Set([...strong, ...maybe.flat()].map((p) => p.id));
  const takes = products.filter((p) => !out.has(p.id) && p.course == null && !looksLikeAddon(p, kind) && !isDrink(p) && !DRINK_SECTION.test(normalize(p.section)) && parseOptionGroups(p.options).length < MAX_OPTION_GROUPS);
  if (!takes.length) return null;

  const make = (list: SuspectProduct[], sure: boolean): SuspectSet[] => {
    const { section } = list[0];
    const whole = !sure || looksLikeAddon({ name: "", section }, kind);
    const near = takes.filter((p) => normalize(p.section) === normalize(section));
    const targets = (near.length ? near : takes).map((p) => p.id);
    // mais do que cabe num grupo: vira outro, nunca some
    return Array.from({ length: Math.ceil(list.length / MAX_OPTION_CHOICES) }, (_, i) => {
      const items = list.slice(i * MAX_OPTION_CHOICES, (i + 1) * MAX_OPTION_CHOICES).map(asChoice);
      return { key: items[0].id, name: (whole ? section.trim() : "Adicionais").slice(0, 37) + (i ? ` ${i + 1}` : ""), section, strong: sure, items, targets };
    });
  };
  const sets = [...bySection(strong).flatMap((l) => make(l, true)), ...maybe.flatMap((l) => make(l, false))];
  return { sets, total: strong.length, key: suspectsKey(strong.map((p) => p.id)) };
}

function bySection<P extends Named>(list: readonly P[]): P[][] {
  const map = new Map<string, P[]>();
  for (const p of list) map.set(normalize(p.section), [...(map.get(normalize(p.section)) ?? []), p]);
  return [...map.values()];
}

/** Curta e igual em qualquer ordem */
export function suspectsKey(ids: string[]): string {
  let h = 5381;
  for (const c of [...ids].sort().join()) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return `${ids.length}-${h.toString(36)}`;
}

/* ------------------------------ produtos soltos que a foto mostra como adicional ------------------------------ */

export type LooseAddon = { id: string; name: string; section: string; price: number; /** grupo em que ele agora está */ group: string; /** já vem marcado na tela: a palavra "adicional" na seção ou no nome confirma. Seção com o nome do grupo ou preço igual não bastam (a lata do combo também se vende sozinha, e a loja pode ter dito que é produto) */ marked: boolean };

/**
 * Produtos da loja que nesta leitura são escolha de um grupo: mesmo nome (com ou sem "Adicional"), em seção de
 * adicionais ou com o nome do grupo, ou com o mesmo preço. `keep` = produtos que a própria lista atualiza: continuam sendo produto.
 */
export function looseAddons(
  products: readonly SuspectProduct[],
  groups: readonly { name: string; choices: readonly { name: string; /** centavos; null = sem preço */ price: number | null }[] }[],
  keep: ReadonlySet<string>,
): LooseAddon[] {
  const names = new Set(groups.map((g) => normalize(g.name)));
  const found = new Map<string, { group: string; prices: (number | null)[] }>();
  for (const g of groups)
    for (const c of g.choices) {
      const k = addonKey(c.name);
      const f = found.get(k) ?? { group: g.name, prices: [] };
      f.prices.push(c.price);
      found.set(k, f);
    }
  return products.flatMap((p) => {
    const f = keep.has(p.id) ? undefined : found.get(addonKey(p.name));
    if (!f || !canBeChoice(p)) return [];
    const marked = looksLikeAddon(p);
    if (!marked && !names.has(normalize(p.section)) && !f.prices.includes(p.price)) return [];
    return [{ id: p.id, name: p.name, section: p.section, price: p.price, group: f.group, marked }];
  });
}
