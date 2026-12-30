import { money } from "@/lib/format";
import { UNIT, parseMeasure, type MeasureUnit } from "@/lib/measure";

/**
 * Como o preço de um item é cobrado. FIXED: preço fechado. FROM: "a partir de" (o preço
 * gravado é o mínimo; o valor final a loja combina). QUOTE: sob orçamento (sem preço; a
 * loja manda o valor depois de ver o serviço). Prestadores de serviço usam muito os dois.
 */
export type PriceType = "FIXED" | "FROM" | "QUOTE";
export const PRICE_TYPES: readonly PriceType[] = ["FIXED", "FROM", "QUOTE"];

export function cleanPriceType(v: unknown): PriceType {
  return v === "FROM" || v === "QUOTE" ? v : "FIXED";
}

/** Tipo de uma linha da sacola ou do pedido. ABOUT: valor aproximado, a loja ainda vai pesar ou medir (nunca é tipo de produto) */
export type LineType = PriceType | "ABOUT";
export const cleanLineType = (v: unknown): LineType => (v === "ABOUT" ? v : cleanPriceType(v));

type Priced = { price: number; promoPrice?: number | null; priceType?: string | null };
type PricedChoice = { id?: string; name?: string; price: number; per?: boolean; by?: Readonly<Record<string, number>> };
/** o que esta regra lê de um grupo de opções (OptionGroup de lib/cart, que importa este arquivo) */
type RequiredGroup = { min: number; fixed?: boolean; role?: string; /** de qual unidade é, no item que vem mais de um */ unit?: string; choices: readonly PricedChoice[] };

/** Diferença de preço desta escolha; no sabor ela pode depender da quantidade escolhida (`by`) */
export const choicePrice = (c: Pick<PricedChoice, "price" | "by">, packId?: string | null): number => (packId ? (c.by?.[packId] ?? c.price) : c.price);

/** Preço que vale agora: o promocional, quando é menor */
const valueOf = (p: Priced) => (p.promoPrice != null && p.promoPrice >= 0 && p.promoPrice < p.price ? p.promoPrice : p.price);

/** O mínimo que as escolhas obrigatórias somam ao preço (item que já vem no combo não é escolha) */
export function requiredExtra(options: readonly RequiredGroup[]): number {
  return options
    .filter((g) => g.min > 0 && !g.fixed)
    .flatMap((g) => g.choices.map((c) => c.price).sort((a, b) => a - b).slice(0, g.min))
    .reduce((a, b) => a + b, 0);
}

/** O máximo que o item custa com as escolhas obrigatórias mais caras (o tamanho grande); os adicionais opcionais ficam de fora */
export function dearestPrice(p: Priced & { options: readonly RequiredGroup[] }): number {
  const need = p.options.filter((g) => g.min > 0 && !g.fixed);
  const packs = need.find((g) => g.role === "pack")?.choices ?? [null];
  const top = (q: PricedChoice | null) =>
    need.filter((g) => g.role !== "pack").flatMap((g) => g.choices.map((c) => choicePrice(c, q?.id)).sort((a, b) => b - a).slice(0, g.min)).reduce((a, b) => a + b, q?.price ?? 0);
  return valueOf(p) + Math.max(...packs.map(top));
}

export type ShownPrice = {
  price: number;
  promoPrice: number | null;
  priceType: PriceType;
  /** por medida: o preço é de 1 unidade dela ("o kg") */
  unit?: MeasureUnit;
  /** por medida com preço por sabor: o mais caro (o que vale agora, com a promoção) */
  max?: number;
  /** por quantidade: a que tem o preço mostrado, já com artigo ("o meio cento") */
  pack?: string;
  /** sob orçamento, em listas e links: o valor de referência ("a partir de R$ 400,00"); só informa */
  about?: number;
};

/** "Meio cento" → "o meio cento"; "Dúzia" → "a dúzia"; "50 unidades" → "por 50 unidades" */
export function packText(name: string): string {
  const first = name
    .split(/\s/)[0]
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  // sigla ("PP") fica como está
  const text = /^\p{Lu}\p{Lu}/u.test(name) ? name : name.charAt(0).toLocaleLowerCase("pt-BR") + name.slice(1);
  if (/^\d|s$/.test(first)) return `por ${text}`;
  return `${/(a|dade|cao)$/.test(first) ? "a" : "o"} ${text}`;
}

/** Menor e maior diferença de preço entre as combinações de quantidade e sabor */
function spread(pack: RequiredGroup | undefined, flavor: RequiredGroup | undefined) {
  let lo = Infinity;
  let hi = 0;
  let name = "";
  for (const q of pack?.choices ?? [null])
    for (const f of flavor?.choices ?? [null]) {
      const v = (q?.price ?? 0) + (f ? choicePrice(f, q?.id) : 0);
      if (v < lo) {
        lo = v;
        name = q?.name ?? "";
      }
      hi = Math.max(hi, v);
    }
  return lo === Infinity ? { lo: 0, hi: 0, name } : { lo, hi, name };
}

/**
 * Preço para MOSTRAR. Item gravado com zero e o valor no tamanho obrigatório não é de graça: vira
 * "a partir de" o tamanho mais barato. A conta da sacola segue com o preço gravado.
 * `measure` é o do produto, como vem do banco.
 */
export function shownPrice(p: Priced & { options: readonly RequiredGroup[]; measure?: unknown }): ShownPrice {
  const priceType = cleanPriceType(p.priceType);
  const measure = priceType === "QUOTE" ? null : parseMeasure(p.measure);
  const pack = measure || priceType === "QUOTE" ? undefined : p.options.find((g) => g.role === "pack");
  const flavor = priceType === "QUOTE" ? undefined : p.options.find((g) => g.role === "flavor");
  if (measure || pack || flavor) {
    // por medida só entra o sabor cobrado por unidade
    const { lo, hi, name } = spread(pack, measure && flavor ? { ...flavor, choices: flavor.choices.map((c) => ({ price: c.per ? c.price : 0 })) } : flavor);
    const base = { price: p.price + lo, promoPrice: p.promoPrice == null ? null : p.promoPrice + lo, priceType };
    if (measure) return { ...base, unit: measure.unit, ...(hi > lo ? { max: valueOf(p) + hi } : {}) };
    if (pack || valueOf(p) + lo > 0) return { ...base, ...(hi > lo ? { priceType: "FROM" } : {}), ...(pack ? { pack: packText(name) } : {}) };
  }
  // vem mais de um e o tamanho de cada um muda o preço: o menor já com todos, como na sacola
  const each = priceType === "QUOTE" || valueOf(p) === 0 ? [] : p.options.filter((g) => g.unit);
  if (each.length) {
    const lo = requiredExtra(each);
    const top = dearestPrice({ price: 0, options: each });
    if (top > 0) return { price: p.price + lo, promoPrice: p.promoPrice == null ? null : p.promoPrice + lo, priceType: top > lo ? "FROM" : priceType };
  }
  const extra = priceType !== "QUOTE" && valueOf(p) === 0 ? requiredExtra(p.options) : 0;
  return extra > 0 ? { price: extra, promoPrice: null, priceType: "FROM" } : { price: p.price, promoPrice: p.promoPrice ?? null, priceType };
}

/**
 * A promoção de um preço mostrado: o que vai riscado ("R$ 25,90" ou, com preço por sabor, "R$ 25,90 a R$ 38,40",
 * igual ao preço de agora) e quanto por cento. Por sabor cada um tem o seu desconto: `pct` null. null = sem promoção
 */
export function promoOf(p: Priced & Pick<ShownPrice, "max">): { was: string; pct: number | null } | null {
  const now = valueOf(p);
  const type = cleanPriceType(p.priceType);
  if (now >= p.price || type === "QUOTE") return null;
  if (type !== "FROM" && p.max != null && p.max > now) return { was: `${money(p.price)} a ${money(p.max + p.price - now)}`, pct: null };
  return { was: money(p.price), pct: Math.round((1 - now / p.price) * 100) };
}

/** No selo: "-22%" ou, sem um número só, "Promoção"; "" = sem selo */
export const promoLabel = (promo: { pct: number | null } | null): string => (!promo ? "" : promo.pct === null ? "Promoção" : promo.pct > 0 ? `-${promo.pct}%` : "");

/**
 * Preço como o cliente lê: "R$ 50,00", "Grátis", "a partir de R$ 50,00" ou "Sob orçamento"; por medida e por
 * quantidade, "R$ 60,00 a R$ 90,00 o kg" e "a partir de R$ 75,00 o meio cento" (use com shownPrice)
 */
export function priceText(p: Priced & Pick<ShownPrice, "unit" | "max" | "pack" | "about">): string {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE") return p.about ? `Sob orçamento · a partir de ${money(p.about)}` : "Sob orçamento";
  const value = valueOf(p);
  const of = p.unit ? UNIT[p.unit].price : p.pack;
  if (of && value > 0) return `${type === "FROM" ? "a partir de " : ""}${money(value)}${type !== "FROM" && p.max && p.max > value ? ` a ${money(p.max)}` : ""} ${of}`;
  if (type === "FROM") return `a partir de ${money(value)}`;
  return value === 0 ? "Grátis" : money(value);
}

/** Sob orçamento com valor de referência: "a partir de R$ 4,00" (só informa, nunca entra em conta); null = não tem */
export const referenceText = (p: Pick<Priced, "price" | "priceType">): string | null =>
  cleanPriceType(p.priceType) === "QUOTE" && p.price > 0 ? `a partir de ${money(p.price)}` : null;

/** "≈ R$ 205,00": o valor muda depois de pesar ou medir */
export const aboutText = (cents: number) => `≈\u00a0${money(cents)}`;

/** Texto que vai com o link do produto: "Pizza por R$ 50,00 · Bella, no Vitraa" */
export function productShareText(p: Priced & { name: string; options: readonly RequiredGroup[]; measure?: unknown }, storeName: string): string {
  const shown = shownPrice(p);
  const price = priceText(shown);
  const how = shown.priceType === "QUOTE" ? "(sob orçamento)" : shown.priceType === "FROM" ? price : price === "Grátis" ? "grátis" : shown.pack?.startsWith("por ") ? price : `por ${price}`;
  return `${p.name} ${how} · ${storeName}, no Vitraa`;
}

/** O valor final de um pedido com estes itens ainda depende da loja? */
export function priceEstimate(types: readonly (string | null | undefined)[]): Estimate {
  const t = types.map(cleanLineType);
  return t.includes("QUOTE") ? "QUOTE" : t.includes("FROM") ? "FROM" : t.includes("ABOUT") ? "ABOUT" : null;
}

/** O que falta para o total fechar: orçamento, valor a combinar ou pesagem (nesta ordem); null = fechado */
export type Estimate = "QUOTE" | "FROM" | "ABOUT" | null;

/**
 * Total de um pedido como se lê: fechado, "a partir de", aproximado ou dependendo de orçamento.
 * `short` é para colunas estreitas (listas do painel): "R$ 50,00+" e "Orçamento".
 */
export function estimateText(total: number, estimate: Estimate, short = false): string {
  if (!estimate) return money(total);
  if (estimate === "ABOUT") return aboutText(total);
  if (estimate === "QUOTE" && total <= 0) return short ? "Orçamento" : "A combinar";
  if (short) return `${money(total)}+`;
  return estimate === "QUOTE" ? `${money(total)} + orçamento` : `a partir de ${money(total)}`;
}

/** Só itens sob orçamento: "Subtotal R$ 0,00" em cima de "a combinar" parece serviço de graça */
export const showsSubtotal = (subtotal: number, estimate: Estimate) => subtotal > 0 || estimate !== "QUOTE";

/** Total de um pedido já feito, a partir dos itens gravados nele */
export function orderTotalText(o: { total: number; items: readonly { priceType?: string | null }[] }, short = false): string {
  return estimateText(o.total, priceEstimate(o.items.map((i) => i.priceType)), short);
}

/** Valor de uma linha de pedido já feito (qty × unitário) */
export function itemPriceText(i: { qty: number; unitPrice: number; priceType?: string | null }): string {
  const value = i.qty * i.unitPrice;
  const type = cleanLineType(i.priceType);
  if (type === "ABOUT") return aboutText(value);
  if (type === "QUOTE") return value > 0 ? `${money(value)} + orçamento` : "Sob orçamento";
  return type === "FROM" ? `a partir de ${money(value)}` : money(value);
}
