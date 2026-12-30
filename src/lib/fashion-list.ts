import { groupLabel } from "./cart";
import { groupBySection } from "./menu-order";
import { normalize } from "./utils";
import { availableSizes, hasVariants, variantAxes, withAxes, type Variant } from "./variants";

/* ==========================================================================
   A lista de peças da loja de roupa: novidades, ordem dentro da seção, filtro
   por tamanho e vendidas. Regras puras: servem na loja e no painel.
   ========================================================================== */

type When = { createdAt: Date | string | number };
type Stocked = { available: boolean; stock: number | null };
type Sized = Stocked & { options: unknown; variants?: readonly Variant[] | null };

export const NEW_DAYS = 14;
export const MAX_NOVELTIES = 12;
const at = (p: When) => new Date(p.createdAt).getTime();

/** Peça cadastrada nos últimos 14 dias */
export const isNew = (p: When, now: Date | number = new Date()): boolean => Number(now) - at(p) <= NEW_DAYS * 86_400_000;

/** Sem unidade ou fora de venda ("Esgotado" no painel) */
export const sold = (p: Stocked): boolean => !p.available || (p.stock != null && p.stock <= 0);

/** "Novidades": até 12, da mais nova para a mais antiga. Vazia quando tudo à venda é novo: só repetiria a loja */
export function novelties<T extends Stocked & When>(products: readonly T[], now: Date | number = new Date()): T[] {
  const selling = products.filter((p) => !sold(p));
  const fresh = selling.filter((p) => isNew(p, now));
  return fresh.length === selling.length ? [] : fresh.sort((a, b) => at(b) - at(a)).slice(0, MAX_NOVELTIES);
}

/**
 * A loja arrumou esta seção à mão? Peça nova sempre entra no fim (`sortOrder` maior), então a ordem gravada segue a data
 * de cadastro. Uma peça na frente de outra mais antiga só acontece quando alguém mexeu
 */
const sortedByHand = (items: readonly When[]) => items.some((p, i) => i > 0 && at(items[i - 1]) > at(p));

/** As seções ficam no lugar; dentro de cada uma a mais nova vem primeiro, menos na que a loja organizou à mão */
export const shopGroups = <T extends When & { section?: string | null; sortOrder: number }>(products: readonly T[]): { section: string; items: T[] }[] =>
  groupBySection([...products]).map(({ section, items }) => ({ section, items: sortedByHand(items) ? items : [...items].sort((a, b) => at(b) - at(a)) }));
export const newestFirst = <T extends When & { section?: string | null; sortOrder: number }>(products: readonly T[]): T[] => shopGroups(products).flatMap((g) => g.items);

/**
 * O que "Organizar" grava (ids, já na sequência da tela). Seção que ficou da mais nova para a mais antiga não foi arrumada
 * à mão: volta à ordem de cadastro, e a próxima novidade continua entrando na frente
 */
export const keepAuto = <T extends When & { id: string; section?: string | null }>(ordered: readonly T[]): string[] =>
  groupBySection(ordered.map((p, sortOrder) => ({ p, section: p.section, sortOrder }))).flatMap(({ items }) => {
    const list = items.map((x) => x.p);
    return (list.every((p, i) => i === 0 || at(list[i - 1]) >= at(p)) ? list.sort((a, b) => at(a) - at(b)) : list).map((p) => p.id);
  });

/**
 * Tamanho e cor da peça que não conta por tamanho. No kit que o cliente monta eles se repetem em cada unidade
 * ("Camiseta 1: Tamanho"), com as mesmas escolhas: vale a primeira
 */
export const looseAxes = (options: unknown) =>
  variantAxes(withAxes(Array.isArray(options) ? options.filter((g) => !/^m[2-9]-/.test(String(g?.id))).map((g) => (/^m1-/.test(String(g?.id)) ? { ...g, name: groupLabel(String(g.name), g.unit) } : g)) : options));

/** Nomes dos tamanhos que dá para comprar agora. Peça antiga, sem quantidade por tamanho, vende todos os dela */
function sizeNames(p: Sized): string[] {
  if (sold(p)) return [];
  const counted = hasVariants(p.variants);
  const { size } = counted ? variantAxes(p.options) : looseAxes(p.options);
  if (!size) return [];
  const has = counted ? new Set(availableSizes(p.options, p.variants!)) : null;
  return size.choices.filter((c) => (has ? has.has(c.id) : !c.off)).map((c) => c.name);
}

const LETTERS = ["rn", "ppp", "pp", "p", "m", "g", "gg", "xg", "xgg", "xxg", "eg", "egg", "exg"];
/** letras, números e o resto pelo nome */
function rank(name: string): [number, number] {
  const n = normalize(name).trim();
  if (LETTERS.includes(n)) return [0, LETTERS.indexOf(n)];
  const num = /^\d+/.exec(n);
  return num ? [1, Number(num[0])] : [2, 0];
}

/** Os tamanhos do filtro: só os que têm unidade, sem repetir, na ordem de quem veste */
export function sizesInStock(products: readonly Sized[]): string[] {
  const names = new Map<string, string>();
  for (const n of products.flatMap(sizeNames)) {
    const key = normalize(n).trim();
    if (!names.has(key)) names.set(key, n);
  }
  return [...names.values()].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || a.localeCompare(b, "pt-BR");
  });
}

/** As peças que têm este tamanho; sem tamanho escolhido, todas */
export function filterBySize<T extends Sized>(products: readonly T[], size: string | null | undefined): T[] {
  if (!size) return [...products];
  const key = normalize(size).trim();
  return products.filter((p) => sizeNames(p).some((n) => normalize(n).trim() === key));
}
