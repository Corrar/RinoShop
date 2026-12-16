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

/** O valor final de um pedido com estes itens ainda depende da loja? */
export function priceEstimate(types: readonly (string | null | undefined)[]): "QUOTE" | "FROM" | null {
  const t = types.map(cleanPriceType);
  return t.includes("QUOTE") ? "QUOTE" : t.includes("FROM") ? "FROM" : null;
}
