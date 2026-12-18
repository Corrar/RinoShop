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

/** Preço como o cliente lê: "R$ 50,00", "a partir de R$ 50,00" ou "Sob orçamento" */
export function priceText(p: { price: number; promoPrice?: number | null; priceType?: string | null }): string {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE") return "Sob orçamento";
  const promo = p.promoPrice != null && p.promoPrice >= 0 && p.promoPrice < p.price;
  const value = money(promo ? (p.promoPrice as number) : p.price);
  return type === "FROM" ? `a partir de ${value}` : value;
}

/**
 * Botão "Pedir orçamento" no topo da loja de projetos: só quando há serviço sob orçamento
 * na lista (a âncora leva até ele) e a loja está recebendo pedidos.
 */
export function showQuoteAction(s: {
  isService: boolean;
  serviceKind: string | null | undefined;
  catalogOnRequest: boolean;
  acceptingOrders: boolean;
  priceTypes: readonly (string | null | undefined)[];
}): boolean {
  return s.isService && s.serviceKind === "project" && !s.catalogOnRequest && s.acceptingOrders && s.priceTypes.some((t) => t === "QUOTE");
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
