import type { ItemFix } from "@/lib/item-check/types";
import { plain } from "@/lib/item-check/suggest";
import { parseMoney } from "@/lib/format";
import { stem, stems } from "./said";

/* ==========================================================================
   Os tamanhos de um item que já está na tela. "A média é 19" não diz de que
   item é: se só um tem tamanho médio, é dele; se dois têm, ninguém chuta. As
   regras (edit.ts) e a conferência da IA (clean.ts) usam a mesma conta.
   Regras puras, em cima do texto de readSaid (sem acento, "r$ 19,00").
   ========================================================================== */

type Item = { name: string; fix: ItemFix };
type Option = NonNullable<ItemFix["flavors"]>["items"][number];

/** "média" é a M, e "G" é a grande */
const LETTERS: readonly (readonly [RegExp, string])[] = [[/\bpequen[oa]s?\b/g, "p"], [/\bmedi[oa]s?\b/g, "m"], [/\bgrandes?\b/g, "g"], [/\bcurt[oa]s?\b/g, "curto"], [/\blong[oa]s?\b/g, "longo"]];
export const SIZE_ADJECTIVE = /\b(?:pequen[oa]s?|medi[oa]s?|grandes?|curt[oa]s?|long[oa]s?)\b/;
/** "300 ml" e "300ml", "1 litro" e "1l" são o mesmo tamanho */
export const sizeWords = (text: string): string[] =>
  LETTERS.reduce((t, [re, letter]) => t.replace(re, letter), text.replace(/(\d) ?(?:litros?|lt)\b/g, "$1l").replace(/(\d) ?(?:quilos?|kilos?)\b/g, "$1kg").replace(/(\d) (?=(?:ml|kg|gr?|cm|l)\b)/g, "$1")).match(/[a-z0-9]+/g) ?? [];
const SIZE = /^(?:pp|p|m|g|gg|xg|xgg|curto|longo|mini|brot(?:o|inho)|familia|gigante|\d+(?:ml|kg|gr?|cm|l))$/;

/** As opções de que o texto fala. "Média família" não é também a "Média" */
export function optionsIn(fix: ItemFix, text: string): Option[] {
  const said = new Set(sizeWords(text));
  const hits = (fix.flavors?.items ?? []).map((option) => ({ option, own: sizeWords(plain(option.name)) })).filter((x) => x.own.length > 0 && x.own.every((w) => said.has(w)));
  return hits.filter((x) => !hits.some((y) => y !== x && y.own.length > x.own.length && x.own.every((w) => y.own.includes(w)))).map((x) => x.option);
}
/** O preço é de cada opção, já escrito ou não */
export const byOption = (fix: ItemFix) => Boolean(fix.flavors?.each || fix.flavors?.items.some((i) => i.price != null));
/** A lista é de tamanhos (e não de sabores)? */
export const isSizes = ({ flavors }: ItemFix) => Boolean(flavors?.items.length) && (flavors!.title === "Tamanho" || flavors!.items.every((i) => sizeWords(plain(i.name)).every((w) => SIZE.test(w))));
const sized = (fix: ItemFix) => isSizes(fix) || (Boolean(fix.flavors?.items.length) && byOption(fix));

/** O conserto com outra lista: falta algum preço, a tela pergunta; sobrou um tamanho só, o preço é o do item */
export function withOptions(fix: ItemFix, items: Option[]): ItemFix {
  const { flavors, ...rest } = fix;
  const priced = items.some((i) => i.price != null) || byOption(fix);
  if (items.length < 2 && priced && isSizes(fix)) return { ...rest, ...(items[0]?.price != null ? { price: items[0].price } : {}) };
  const { title, max } = flavors!;
  if (!priced) return { ...fix, flavors: { title, items, max: Math.max(1, Math.min(max, items.length)) } };
  return { ...rest, price: undefined, flavors: { title, items, max: 1, ...(items.every((i) => i.price != null) ? {} : { each: true as const }) } };
}
/** Cada tamanho com o seu preço. A camiseta de um preço só passa esse preço para todos os tamanhos */
export const spread = (fix: ItemFix): Option[] => (fix.flavors?.items ?? []).map((i) => (byOption(fix) || fix.price == null ? i : { ...i, price: fix.price }));
/** O tamanho novo entra na ordem do preço */
export function addOption(items: readonly Option[], next: Option): Option[] {
  const at = next.price == null ? -1 : items.findIndex((i) => i.price != null && i.price > next.price!);
  return at < 0 ? [...items, next] : [...items.slice(0, at), next, ...items.slice(at)];
}

const FILL = new Set("a o as os de da do das dos na no nas nos em e ou para pra por que um uma ao agora hoje ja preco precos valor valores tamanho tamanhos custa custam custar sai saem fica ficou vale passou passa era eram vai vou ser virou mudou aumentou subiu sobe baixou baixa abaixou aumenta muda esta certo certa errado errada so tambem tem temos mais reais real cada favor pode poderia isso esse essa quero queria nao faco fazemos vendo vendemos tenho trabalho com".split(" "));
const VERB = /^(?:tir[aeo]r?|remov[aeo]r?|apag(?:a|ar|ue)|exclu(?:i|a|ir)|delet(?:a|ar|e)|elimin(?:a|ar|e)|acrescent(?:a|ar|e)|adicion(?:a|ar|e)|inclu(?:i|a|ir)|coloc(?:a|ar)|coloque|bot(?:a|ar|e)|poe|ponha|cadastr(?:a|ar|e)|mud(?:a|ar|e)|troc(?:a|ar)|troque|alter(?:a|ar|e)|corrig(?:e|ir)|corrija|arrum(?:a|ar|e)|aument(?:a|ar|e)|baix(?:a|ar|e)|abaix(?:a|ar|e)|sub(?:a|ir)|sobe|diminu(?:i|a|ir)|reduz(?:a|ir)?|desc[ea]|reajust(?:a|ar|e)|faz|faca|deix[ae])$/;

/** `options` vazio = o tamanho dito (`fresh`) ainda não está na lista. `vague` = serve para mais de um item */
export type SizeTalk<T> = { item: T; options: Option[]; fresh: string; /** o nome do item está na frase */ named: boolean; at: number } | { vague: string[]; example: string };
export const isVague = <T>(x: SizeTalk<T> | null): x is Extract<SizeTalk<T>, { vague: string[] }> => x !== null && "vague" in x;

/** O texto fala só de tamanho, com ou sem o nome do item? null = fala de outra coisa. `last` é o item de que a frase falava antes */
export function sizeTalk<T>(text: string, list: readonly T[], of: (x: T) => Item, last?: T): SizeTalk<T> | null {
  const items = list.map((x) => ({ x, ...of(x) }));
  const all = items.filter((i) => sized(i.fix));
  if (!all.length) return null;
  // preço e porcentagem somem, mas o lugar das palavras fica
  const bare = text.replace(/r\$ \d+,\d{2}|\d+(?:,\d+)? ?(?:%|por cento)/g, (m) => " ".repeat(m.length));
  const choices = new Set(all.flatMap((i) => i.fix.flavors!.items.flatMap((o) => sizeWords(plain(o.name)))));
  const sizes: { at: number; raw: string }[] = [];
  const rest: string[] = [];
  let verb = false;
  for (const m of bare.matchAll(/\d+(?:,\d+)? ?(?:ml|kg|gr?|cm|lt?|litros?|quilos?|kilos?)\b|[a-z0-9]+/g)) {
    const [w] = m;
    if (sizeWords(w).every((s) => SIZE.test(s) || (choices.has(s) && !FILL.has(s)))) sizes.push({ at: m.index, raw: w });
    else if (!verb && VERB.test(w)) verb = true;
    else if (!FILL.has(w)) rest.push(w);
  }
  if (!sizes.length) return null;
  const fresh = sizes.map((s) => s.raw).join(" ");
  const said = new Set(sizeWords(fresh));
  const talk = (i: (typeof items)[number], named: boolean): SizeTalk<T> => ({ item: i.x, options: optionsIn(i.fix, fresh), fresh, named, at: sizes[0].at });
  if (rest.length) {
    const words = rest.map(stem);
    // "Bolo grande" é outro item, e não um tamanho do Bolo
    if (items.some((i) => !sized(i.fix) && sizeWords(plain(i.name)).filter((w) => !FILL.has(w)).every((w) => said.has(w) || words.includes(stem(w))))) return null;
    const own = all.filter((i) => stems(i.name).includes(words[0]) && words.includes(stems(i.name)[0]) && words.every((w) => stems(i.name).includes(w)));
    return own.length === 1 ? talk(own[0], true) : null;
  }
  const before = all.find((i) => i.x === last);
  if (before) return talk(before, false);
  const has = all.filter((i) => optionsIn(i.fix, fresh).length > 0);
  // "Média com leite" também atende por "a média"
  const alike = items.filter((i) => !sized(i.fix) && said.has(sizeWords(plain(i.name))[0]));
  // "a de 700ml" é do açaí, e não da marmita pequena, média e grande
  const kind = all.filter((i) => isSizes(i.fix) && i.fix.flavors!.items.some((o) => /\d/.test(o.name)) === /\d/.test(fresh));
  const could = [...(has.length ? has : kind.length ? kind : all), ...alike];
  if (could.length === 1) return talk(could[0], false);
  return { vague: could.map((i) => i.name), example: `${(has[0] ?? all[0]).name.toLocaleLowerCase("pt-BR")} ${(has[0] ?? all[0]).fix.flavors!.items[0].name.toLocaleLowerCase("pt-BR")}` };
}
export const vagueText = ({ vague, example }: { vague: string[]; example: string }) => `Isso serve para ${vague.slice(0, -1).join(", ")} e ${vague.at(-1)}, e ficou como estava. Escreva o nome do item junto, por exemplo: ${example} agora é 19.`;

export type SaidSize<T> = { item: T; /** o nome de uma opção que já existe, ou o que a pessoa escreveu */ option: string; cents: number };
/** O preço que o pedido dá para cada tamanho: "a P é 16 e a G 25" */
export function sizePrices<T>(text: string, list: readonly T[], of: (x: T) => Item): SaidSize<T>[] {
  const marks = [...text.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, cents: parseMoney(m[1]) }));
  const out: SaidSize<T>[] = [];
  let last: T | undefined;
  marks.forEach((m, n) => {
    const part = text.slice(n ? marks[n - 1].end : 0, m.at);
    // "de 18 para 19": vale o segundo
    if (n && out.length && /^ (?:para|pra|por) $/.test(part)) return void (out[out.length - 1].cents = m.cents);
    const talk = sizeTalk(part, list, of, last) ?? (marks.length === 1 ? sizeTalk(text, list, of) : null);
    if (!talk || isVague(talk)) return void (last = undefined);
    last = talk.item;
    if (talk.options.length < 2) out.push({ item: talk.item, option: talk.options[0]?.name ?? talk.fresh, cents: m.cents });
  });
  return out;
}
