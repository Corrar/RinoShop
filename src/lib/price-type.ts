import { money } from "@/lib/format";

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

type Priced = { price: number; promoPrice?: number | null; priceType?: string | null };
/** o que esta regra lê de um grupo de opções (OptionGroup de lib/cart, que importa este arquivo) */
type RequiredGroup = { min: number; fixed?: boolean; choices: readonly { price: number }[] };

/** Preço que vale agora: o promocional, quando é menor */
const valueOf = (p: Priced) => (p.promoPrice != null && p.promoPrice >= 0 && p.promoPrice < p.price ? p.promoPrice : p.price);

/** O mínimo que as escolhas obrigatórias somam ao preço (item que já vem no combo não é escolha) */
export function requiredExtra(options: readonly RequiredGroup[]): number {
  return options
    .filter((g) => g.min > 0 && !g.fixed)
    .flatMap((g) => g.choices.map((c) => c.price).sort((a, b) => a - b).slice(0, g.min))
    .reduce((a, b) => a + b, 0);
}

/**
 * Preço para MOSTRAR. Item gravado com zero e o valor no tamanho obrigatório não é de graça: vira
 * "a partir de" o tamanho mais barato. A conta da sacola segue com o preço gravado.
 */
export function shownPrice(p: Priced & { options: readonly RequiredGroup[] }): { price: number; promoPrice: number | null; priceType: PriceType } {
  const priceType = cleanPriceType(p.priceType);
  const extra = priceType !== "QUOTE" && valueOf(p) === 0 ? requiredExtra(p.options) : 0;
  return extra > 0 ? { price: extra, promoPrice: null, priceType: "FROM" } : { price: p.price, promoPrice: p.promoPrice ?? null, priceType };
}

/** Preço como o cliente lê: "R$ 50,00", "Grátis", "a partir de R$ 50,00" ou "Sob orçamento" */
export function priceText(p: Priced): string {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE") return "Sob orçamento";
  const value = valueOf(p);
  if (type === "FROM") return `a partir de ${money(value)}`;
  return value === 0 ? "Grátis" : money(value);
}

/** Texto que vai com o link do produto: "Pizza por R$ 50,00 · Bella, no Vitraa" */
export function productShareText(p: Priced & { name: string; options: readonly RequiredGroup[] }, storeName: string): string {
  const shown = shownPrice(p);
  const price = priceText(shown);
  const how = shown.priceType === "QUOTE" ? "(sob orçamento)" : shown.priceType === "FROM" ? price : price === "Grátis" ? "grátis" : `por ${price}`;
  return `${p.name} ${how} · ${storeName}, no Vitraa`;
}

/** O valor final de um pedido com estes itens ainda depende da loja? */
export function priceEstimate(types: readonly (string | null | undefined)[]): "QUOTE" | "FROM" | null {
  const t = types.map(cleanPriceType);
  return t.includes("QUOTE") ? "QUOTE" : t.includes("FROM") ? "FROM" : null;
}

type Estimate = "QUOTE" | "FROM" | null;

/**
 * Total de um pedido como se lê: fechado, "a partir de" ou dependendo de orçamento.
 * `short` é para colunas estreitas (listas do painel): "R$ 50,00+" e "Orçamento".
 */
export function estimateText(total: number, estimate: Estimate, short = false): string {
  if (!estimate) return money(total);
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
  const type = cleanPriceType(i.priceType);
  if (type === "QUOTE") return value > 0 ? `${money(value)} + orçamento` : "Sob orçamento";
  return type === "FROM" ? `a partir de ${money(value)}` : money(value);
}
