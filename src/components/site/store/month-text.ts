import type { ChosenOption, MonthOffer } from "@/lib/cart";
import { orderedMonths, monthlyText, type Months } from "@/lib/monthly";

/* Serviço por mês na ficha e na sacola: a duração escolhida, dita do mesmo jeito nos dois. Puro, sem tela. */

/** A duração escolhida e o texto dela: "3 meses, 1 consulta por mês" */
export function monthOf(offer: MonthOffer, chosen: readonly ChosenOption[]): { months: Months; text: string } | null {
  const months = orderedMonths({ options: chosen });
  return months && { months, text: monthlyText(months, offer.visits, offer.word) };
}

/** As escolhas da linha, com quantas por mês junto da duração */
export function monthSaid(offer: MonthOffer | undefined, chosen: ChosenOption[]): ChosenOption[] {
  const month = offer && monthOf(offer, chosen);
  return month ? chosen.map((c) => (c.role === "pack" ? { ...c, name: month.text } : c)) : chosen;
}
