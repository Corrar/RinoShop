import { money } from "./format";

type Benefit = { discountType: string; discountValue: number; minOrder: number | null; firstOrderOnly: boolean };

/** O que o cupom dá, em poucas letras: "5% OFF", "R$ 8 OFF", "Entrega grátis", "Brinde" */
export function benefitValue(c: Pick<Benefit, "discountType" | "discountValue">): string {
  if (c.discountType === "PERCENT") return `${c.discountValue}% OFF`;
  if (c.discountType === "FIXED") return `${money(c.discountValue).replace(",00", "")} OFF`;
  return c.discountType === "FREE_DELIVERY" ? "Entrega grátis" : "Brinde";
}

/** Quando vale: "na primeira compra", "acima de R$ 30" (null = sem condição). Com as duas, a compra mínima aparece junto. */
export function benefitRule(c: Pick<Benefit, "minOrder" | "firstOrderOnly">): string | null {
  const min = c.minOrder ? `acima de ${money(c.minOrder).replace(",00", "")}` : null;
  if (c.firstOrderOnly) return min ? `na 1ª compra, ${min}` : "na primeira compra";
  return min;
}

/** Linha verde do cartão da loja: "5% OFF na primeira compra" */
export const benefitLine = (c: Benefit) => [benefitValue(c), benefitRule(c)].filter(Boolean).join(" ");
