import { dealCond, dealLive, dealValue, nextDealDay, reais, type Deal } from "./deal";
import { addDays, weekdayOf } from "./calendar-grid";
import { closedByHours, openState, parseHours, zonedClock } from "./hours";
import { slotDay } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import type { StoreZone } from "./store-zone";
import type { StoreKind } from "./verticals";

type StoreClock = { openingHours: string; tz: StoreZone };

/** Vale agora ("NOW") ou ainda começa hoje ("LATER")? null = outro dia, já passou ou a loja não abre mais hoje */
export function dealToday(d: Deal, s: StoreClock, now: Date): "NOW" | "LATER" | null {
  const state = openState(s.openingHours, now, s.tz);
  if (closedByHours({ open: state.open, openLabel: state.label }) && !state.label.startsWith("Abre hoje")) return null;
  if (dealLive(d, now, s.tz, s.openingHours)) return "NOW";
  return nextDealDay(d, now, s.tz) === slotDay(now, 0, s.tz) ? "LATER" : null;
}

/** Ordem de destaque: % e "leve e pague" (pela parte que sai de graça), preço especial, e as em reais pelo valor; a entrega grátis conta como uma taxa comum */
function weight(d: Deal): number {
  switch (d.discountType) {
    case "PERCENT":
      return 1_000_000 + d.discountValue;
    case "PAY":
      return 1_000_000 + Math.round((1 - (d.payQty ?? d.minQty) / d.minQty) * 100);
    case "PRICE":
      return 900_000;
    case "FIXED":
      return d.discountValue;
    case "DELIVERY":
      return 500;
    // outro item quase de graça chama tanto quanto um "leve e pague"; "o 2º com 50%" é um quarto dos dois
    case "BUY":
      return d.getKind === "FREE" ? 1_000_040 : d.getKind === "PRICE" ? 1_000_015 : d.getKind === "PERCENT" ? 1_000_000 + Math.round((d.discountValue * d.getQty) / (d.minQty + d.getQty)) : d.discountValue;
    case "TIERS": {
      const [first] = d.tiers;
      return !first ? 0 : first.kind === "PERCENT" ? 1_000_000 + first.value : first.value;
    }
  }
}

/** As promoções de hoje de uma loja: a que já vale antes, e a de desconto maior primeiro */
export function dealsOfToday(deals: readonly Deal[], s: StoreClock, now: Date): { deal: Deal; live: boolean }[] {
  return deals
    .flatMap((deal) => {
      const when = dealToday(deal, s, now);
      return when ? [{ deal, live: when === "NOW" }] : [];
    })
    .sort((a, b) => Number(b.live) - Number(a.live) || weight(b.deal) - weight(a.deal));
}

/** As que valem amanhã e não estão entre as de hoje, para o cliente se programar. Loja que não abre amanhã não promete nada */
export function dealsOfTomorrow(deals: readonly Deal[], s: StoreClock, now: Date): Deal[] {
  const day = addDays(slotDay(now, 0, s.tz), 1);
  const hours = parseHours(s.openingHours);
  if (Object.keys(hours).length && !hours[String(weekdayOf(day))]?.length) return [];
  const midnight = slotInstant(`${day}|00:00`, s.tz)!;
  return deals.filter((d) => !dealToday(d, s, now) && nextDealDay(d, midnight, s.tz) === day).sort((a, b) => weight(b) - weight(a));
}

/** A hora em que a promoção que vale agora termina, se for hoje: "22:00". null = o dia todo, ou só acaba depois da meia-noite */
export function dealEnds(d: Pick<Deal, "from" | "to">, at: Date, tz: StoreZone): string | null {
  if (d.from === d.to) return null;
  const { minutes } = zonedClock(at, tz);
  return minutes < Number(d.to.slice(0, 2)) * 60 + Number(d.to.slice(3)) ? d.to : null;
}

/** "Acaba às 22:00" */
export const endsText = (to: string) => `Acaba ${to.startsWith("01:") ? "à" : "às"} ${to}`;

/** "Hoje: R$ 5 OFF" ou, com hora para começar, "Hoje às 18:00: R$ 5 OFF" (a linha verde do cartão da loja) */
export function todayDealText(deals: readonly Deal[], s: StoreClock, now: Date, kind?: StoreKind): string | null {
  const [best] = dealsOfToday(deals, s, now);
  if (!best) return null;
  const { deal: d, live } = best;
  const value = d.discountType === "PRICE" && d.minQty === 1 ? `itens por ${reais(d.discountValue)}` : dealValue(d, kind);
  // "entrega grátis" sozinho parece valer para qualquer pedido
  const from = d.discountType === "DELIVERY" && d.minTotal > 0 ? ` a partir de ${reais(d.minTotal)}` : "";
  const cond = dealCond(d, kind);
  return `${live ? "Hoje" : `Hoje às ${d.from}`}: ${value}${cond && ` ${cond}`}${from}`;
}

/** O mesmo no selo do cartão estreito, só a oferta: "R$ 5", "3 por 2", "Frete grátis" */
export const dealBadge = (text: string) =>
  text
    .replace(/^.*: /, "")
    .replace(/ (?:no|na) (?:Pix|cartão|dinheiro|retirada|entrega|local|seu endereço)\b.*$/, "")
    .replace(/ OFF(?: até .*)?$/, "")
    .replace(/^Compre e leve (?:por |com )?/, "Leve por ")
    .replace(/^Leve por (\d+%|R\$ [\d.,]+)$/, (all, v: string) => (/ com /.test(text) ? `Leve com ${v}` : all))
    .replace(/^Compre e ganhe brinde$/, "Brinde")
    .replace(/^(\d+º) item (?:com|por) /, "$1: ")
    .replace(/^Compre (\d+) e leve mais (\d+) .*$/, "Leve $1 + $2")
    .replace(/^Leve (\d+), pague (\d+)$/, "$1 por $2")
    .replace(/^itens por /, "Por ")
    .replace(/^Entrega grátis.*$/, "Frete grátis")
    .replace(/^Deslocamento grátis.*$/, "Taxa grátis");
