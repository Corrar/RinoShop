import { addonKey, looksLikeAddon, plainAddonName } from "@/lib/addon-suspects";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { isDrink } from "@/lib/home-shelves";
import { normalize } from "@/lib/utils";
import { choiceCents, type PhotoChoice, type PhotoGroup } from "./groups";
import type { PhotoList, PhotoRow } from "./rows";

/**
 * "É um adicional" e "Isto é um produto": passa item para grupo e escolha para item na lista em conferência. Sempre
 * devolve outra lista; o que não existe mais não muda nada. Usado pela tela, pelas perguntas e pela conferência da IA.
 */

/** chave que ninguém usa na lista */
export function freshKey(list: PhotoList, prefix: string): string {
  const used = new Set([...list.items, ...list.groups].map((x) => x.key));
  let n = 0;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

const priceOf = ({ price }: PhotoRow) => {
  const v = price.trim() ? parseMoney(price) : Number.NaN;
  return Number.isFinite(v) && v > 0 && v <= MAX_MONEY_CENTS ? v : null;
};
export const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

export const food = (r: PhotoRow) => !isDrink(r);
const DESSERTS = /^sobremesas?\b/;
/** "Todos, menos bebidas": onde um adicional geral pode valer, e o texto que diz o que fica de fora */
export function general(items: readonly PhotoRow[]): { rows: PhotoRow[]; label: string } {
  const eat = items.filter(food);
  const main = eat.filter((r) => !DESSERTS.test(normalize(r.section)));
  const rows = main.length ? main : eat;
  const out = [eat.length < items.length && "bebidas", rows.length < eat.length && "sobremesas"].filter(Boolean);
  return { rows, label: out.length ? `Todos, menos ${out.join(" e ")}` : "Todos" };
}

const INGREDIENTS = /\b(molhos?|cremes?|queijos?|proteinas?|complementos?|coberturas?|caldas?|recheios?|toppings?|acompanhamentos?)\b/;
/** Seções de ingrediente em que tudo custa bem menos que a comida do cardápio: podem ser adicionais */
export function cheapIngredients(items: readonly PhotoRow[]): PhotoRow[] {
  const inside = (r: PhotoRow) => INGREDIENTS.test(normalize(r.section));
  if (!items.some(inside)) return [];
  const usual = middle(items.filter((r) => !inside(r) && food(r) && !looksLikeAddon(r)).flatMap((r) => priceOf(r) ?? []));
  const cheap = (r: PhotoRow) => canBeAddon(r) && (priceOf(r) ?? Infinity) <= usual / 3;
  const dear = new Set(items.filter((r) => !cheap(r)).map((r) => normalize(r.section)));
  return items.filter((r) => inside(r) && !dear.has(normalize(r.section)));
}

/** Onde vale um adicional novo, quando ninguém disse: na comida, fora bebida, sobremesa e o que também é adicional */
export function addonTakers(items: readonly PhotoRow[], moving: readonly string[]): PhotoRow[] {
  const cheap = cheapIngredients(items);
  return general(items.filter((r) => !moving.includes(r.key) && !looksLikeAddon(r) && !cheap.includes(r))).rows;
}

/** Cabe numa escolha? Preço por kg, sob consulta e item com escolhas próprias não */
export const canBeAddon = (r: PhotoRow) => !r.measure && r.priceType === "FIXED" && !r.groups?.length;
/** O item como escolha: sem a palavra "Adicional", com o preço que o cliente paga */
export const rowAsChoice = (r: PhotoRow): PhotoChoice => ({ name: plainAddonName(r.name).slice(0, 60).trim(), price: r.promo || r.price });

const link = (r: PhotoRow, keys: readonly string[]): PhotoRow => ({ ...r, groups: [...new Set([...(r.groups ?? []), ...keys])] });
const unlink = (r: PhotoRow, key: string): PhotoRow => {
  if (!r.groups?.includes(key)) return r;
  const { groups, ...rest } = r;
  const left = groups.filter((k) => k !== key);
  return left.length ? { ...rest, groups: left } : rest;
};

/**
 * Itens da lista viram escolhas de um grupo: o de chave `group`, ou o de nome `name` (criado se não existir, valendo em
 * `items` ou onde diz addonTakers). Item que não cabe numa escolha, ou que o grupo já tem com outro preço, fica.
 */
export function rowsToGroup(list: PhotoList, rows: readonly string[], to: { group?: string; name?: string; items?: readonly string[] }): PhotoList {
  const moving = list.items.filter((r) => rows.includes(r.key) && canBeAddon(r));
  if (!moving.length) return list;
  const name = to.name?.trim().slice(0, 40) || "Adicionais";
  const old = list.groups.find((g) => (to.group ? g.key === to.group : normalize(g.name) === normalize(name)));
  if (to.group && !old) return list;
  const choices = [...(old?.choices ?? [])];
  const out = new Set<string>();
  for (const r of moving) {
    const c = rowAsChoice(r);
    const at = choices.findIndex((x) => addonKey(x.name) === addonKey(c.name));
    // dois preços lidos: vão os dois, e a tela pede para a loja escolher
    if (at < 0) choices.push(c, ...(r.alt && r.alt !== c.price ? [{ ...c, price: r.alt }] : []));
    else if (r.alt) continue;
    else if (!choices[at].price) choices[at] = { ...choices[at], price: c.price };
    else if (c.price && choiceCents(c.price) !== choiceCents(choices[at].price)) continue;
    out.add(r.key);
  }
  const items = list.items.filter((r) => !out.has(r.key));
  const key = old?.key ?? freshKey(list, "n");
  // lista livre que passa do que cabe num grupo continua em outro; com regra (mínimo), a tela avisa
  const free = !(old && (old.min || old.max < MAX_OPTION_CHOICES));
  const first: PhotoGroup = { ...(old ?? { key, name, min: 0, max: MAX_OPTION_CHOICES, unsure: false }), choices: free ? choices.slice(0, MAX_OPTION_CHOICES) : choices };
  const users = new Set(old ? items.filter((r) => r.groups?.includes(key)).map((r) => r.key) : (to.items ?? addonTakers(list.items, rows).map((r) => r.key)));
  const more: PhotoGroup[] = [];
  for (let i = MAX_OPTION_CHOICES; free && i < choices.length; i += MAX_OPTION_CHOICES)
    more.push({ ...first, key: freshKey({ items, groups: [...list.groups, first, ...more] }, "n"), name: `${first.name.slice(0, 37)} ${more.length + 2}`, choices: choices.slice(i, i + MAX_OPTION_CHOICES) });
  const keys = [key, ...more.map((g) => g.key)];
  if (!items.some((r) => users.has(r.key))) first.unsure = true;
  return {
    items: items.map((r) => (users.has(r.key) ? link(r, keys) : r)),
    groups: [...(old ? list.groups.map((g) => (g.key === key ? first : g)) : [...list.groups, first]), ...more],
  };
}

/** Uma escolha do grupo (pela posição) vira item, no fim da seção. Grupo que fica vazio sai */
export function choiceToRow(list: PhotoList, group: string, index: number, section?: string): PhotoList {
  const g = list.groups.find((x) => x.key === group);
  const c = g?.choices[index];
  if (!g || !c) return list;
  const free = choiceCents(c.price) === 0;
  const row: PhotoRow = { key: freshKey(list, "n"), name: c.name, price: free ? "" : c.price, priceType: "FIXED", description: "", section: section?.trim().slice(0, 40) || g.name, unsure: free || !c.price };
  const at = list.items.findLastIndex((r) => normalize(r.section) === normalize(row.section));
  const items = at < 0 ? [...list.items, row] : [...list.items.slice(0, at + 1), row, ...list.items.slice(at + 1)];
  const next = { items, groups: list.groups.map((x) => (x.key === group ? { ...x, choices: x.choices.filter((_, i) => i !== index) } : x)) };
  return g.choices.length > 1 ? next : dropGroup(next, group);
}

/** O grupo inteiro vira itens */
export function groupToRows(list: PhotoList, group: string, section?: string): PhotoList {
  let out = list;
  for (let n = list.groups.find((g) => g.key === group)?.choices.length ?? 0; n > 0; n--) out = choiceToRow(out, group, 0, section);
  return out;
}

export function dropGroup(list: PhotoList, group: string): PhotoList {
  return { items: list.items.map((r) => unlink(r, group)), groups: list.groups.filter((g) => g.key !== group) };
}

/** O grupo passa a valer só nestes itens */
export function setGroupItems(list: PhotoList, group: string, rows: readonly string[]): PhotoList {
  if (!list.groups.some((g) => g.key === group)) return list;
  return { ...list, items: list.items.map((r) => (rows.includes(r.key) ? link(r, [group]) : unlink(r, group))) };
}
