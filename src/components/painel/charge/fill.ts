import type { ChargeTrade } from "@/lib/charge-mode";
import { withIds } from "@/lib/quote-questions";
import type { ServiceQuestion } from "@/lib/service-questions";
import { startAsks, suggestionMode, type Basics } from "@/lib/trade-fill";
import type { ServiceSuggestion, TradePack } from "@/lib/trade-packs";
import { changeUnit, emptyCharge, type ChargeForm } from "./form";

/** O jeito de cobrar do serviço pronto, com as quantidades e a medida dele. O preço fica em branco: é o da loja */
export function fillCharge(s: ServiceSuggestion, trade: ChargeTrade): ChargeForm {
  const f = emptyCharge(trade, suggestionMode(s));
  if (s.packs) return { ...f, qty: { ...f.qty, packs: s.packs.map(([name], i) => ({ id: `cb_q${i + 1}`, name, price: "", own: true })) } };
  return s.unit ? { ...f, measure: changeUnit(f.measure, s.unit) } : f;
}

/** Um toque na ficha: o formulário inteiro, menos o preço */
export function starter(pack: TradePack, s: ServiceSuggestion, trade: ChargeTrade): Basics & { name: string; charge: ChargeForm; questions: ServiceQuestion[] } {
  const charge = fillCharge(s, trade);
  return {
    name: s.name,
    section: s.section,
    duration: s.durationMin,
    returns: s.returnDays ?? null,
    description: s.description ?? "",
    charge,
    questions: s.questions ? withIds(s.questions) : charge.mode === "quote" ? startAsks(pack, s.name) : [],
  };
}
