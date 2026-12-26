import { deliveryFeeRange, parseZones } from "./cart";
import { money } from "./format";
import type { StoreKind } from "./verticals";

/* Taxa e tempo da entrega em texto: os cartões, a página da loja, a prévia do link e a do painel dizem o mesmo */

/** menor e maior taxa em centavos; null = a combinar */
export type FeeRange = { min: number | null; max: number | null };

/** Menor e maior taxa da loja, contando as taxas por bairro */
export function storeFeeRange(s: { deliveryFee: number | null; deliveryZones?: unknown; deliveryZonesOnly?: boolean }): FeeRange {
  const rules = { deliveryFee: s.deliveryFee, deliveryZones: parseZones(s.deliveryZones), deliveryZonesOnly: Boolean(s.deliveryZonesOnly) };
  const range = deliveryFeeRange(rules);
  // grátis só em alguns bairros e a combinar nos outros: não dá para prometer entrega grátis
  return range.max === 0 && !rules.deliveryZonesOnly && rules.deliveryFee == null ? { min: null, max: null } : range;
}

/** Entrega grátis para todo bairro que a loja atende */
export const freeDelivery = (s: { deliveryAvailable: boolean; feeRange: FeeRange }) => s.deliveryAvailable && s.feeRange.max === 0;

/** Taxa de loja que cobra por bairro: "R$ 3,00 a R$ 8,00" (sem bairro escolhido) */
export function feeRangeText(range: FeeRange) {
  if (range.min == null || range.max == null) return "Taxa conforme o bairro";
  if (range.min === range.max) return range.min === 0 ? "Entrega grátis" : money(range.min);
  return `${range.min === 0 ? "Grátis" : money(range.min)} a ${money(range.max)}`;
}

/** "30–50 min", "30 min" ou "até 50 min": a loja pode preencher só um dos dois */
export function deliveryTimeText(min: number | null, max: number | null) {
  if (min && max) return `${min}–${max} min`;
  if (min) return `${min} min`;
  return max ? `até ${max} min` : null;
}

/** Prévia do link: "Entrega R$ 3 a R$ 8 · 30–50 min" (sem os centavos zerados). Grátis para todos diz só isso */
export function deliveryShareText(s: Parameters<typeof storeFeeRange>[0] & { deliveryTimeMin: number | null; deliveryTimeMax: number | null; kind?: StoreKind }) {
  if (s.kind === "service") return "Atende no seu endereço";
  const range = storeFeeRange(s);
  if (range.max === 0) return "Entrega grátis";
  const fee = range.max == null ? "" : ` ${feeRangeText(range).replaceAll(",00", "").replace("Grátis", "grátis")}`;
  const time = deliveryTimeText(s.deliveryTimeMin, s.deliveryTimeMax);
  return `Entrega${fee}${time ? ` · ${time}` : ""}`;
}
