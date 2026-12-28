import { dealLive, dealValue, nextDealDay, type Deal } from "./deal";
import { closedByHours, openState } from "./hours";
import { slotDay } from "./preferred-slot";
import type { StoreZone } from "./store-zone";

type StoreClock = { openingHours: string; tz: StoreZone };

/** Vale agora ("NOW") ou ainda começa hoje ("LATER")? null = outro dia, já passou ou a loja não abre mais hoje */
export function dealToday(d: Deal, s: StoreClock, now: Date): "NOW" | "LATER" | null {
  const state = openState(s.openingHours, now, s.tz);
  if (closedByHours({ open: state.open, openLabel: state.label }) && !state.label.startsWith("Abre hoje")) return null;
  if (dealLive(d, now, s.tz, s.openingHours)) return "NOW";
  return nextDealDay(d, now, s.tz) === slotDay(now, 0, s.tz) ? "LATER" : null;
}

const weight = (d: Deal) => (d.discountType === "PERCENT" ? 1_000_000 : 0) + d.discountValue;

/** As promoções de hoje de uma loja: a que já vale antes, e a de desconto maior primeiro */
export function dealsOfToday(deals: readonly Deal[], s: StoreClock, now: Date): { deal: Deal; live: boolean }[] {
  return deals
    .flatMap((deal) => {
      const when = dealToday(deal, s, now);
      return when ? [{ deal, live: when === "NOW" }] : [];
    })
    .sort((a, b) => Number(b.live) - Number(a.live) || weight(b.deal) - weight(a.deal));
}

/** "Hoje: R$ 5 OFF" ou, com hora para começar, "Hoje às 18:00: R$ 5 OFF" (a linha verde do cartão da loja) */
export function todayDealText(deals: readonly Deal[], s: StoreClock, now: Date): string | null {
  const [best] = dealsOfToday(deals, s, now);
  return best ? `${best.live ? "Hoje" : `Hoje às ${best.deal.from}`}: ${dealValue(best.deal)}` : null;
}
