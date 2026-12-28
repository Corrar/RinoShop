import { asksGoing, asksHim } from "@/components/motoboy/text";
import type { DayView } from "@/lib/courier/deal-view";
import { localDayKey } from "@/lib/dates";
import type { Mode } from "@/lib/courier/types";
import type { StoreZone } from "@/lib/store-zone";

/** Um dia do combinado com o que a agenda mostra da loja. `route`: caminho no Maps; null = loja sem endereço ou que saiu do Vitraa */
export type RiderDay = DayView & { dealId: string; storeName: string; address: string; route: string | null; phone: string | null; slug: string | null; tz: StoreZone };

/** asks: falta um toque dele. agenda: marcado ou acontecendo. settling: já passou e falta acertar ou receber */
export function splitDays(days: RiderDay[], now: string): Record<"asks" | "agenda" | "settling", RiderDay[]> {
  const out = { asks: [] as RiderDay[], agenda: [] as RiderDay[], settling: [] as RiderDay[] };
  for (const d of days.filter((x) => x.open).sort((a, b) => a.start.localeCompare(b.start)))
    (asksHim(d) || asksGoing(d, now) ? out.asks : ["BOOKED", "ARRIVED", "WORKING"].includes(d.stage) ? out.agenda : out.settling).push(d);
  return out;
}

/** Os dias da agenda sob "Hoje", "Amanhã" ou a data, no relógio de cada loja */
export function byDate(days: RiderDay[], now: string): { title: string; days: RiderDay[] }[] {
  const groups: { title: string; days: RiderDay[] }[] = [];
  for (const d of days) {
    const title = dateTitle(d, now);
    const group = groups.find((g) => g.title === title);
    if (group) group.days.push(d);
    else groups.push({ title, days: [d] });
  }
  return groups;
}

function dateTitle(d: RiderDay, now: string): string {
  const key = localDayKey(new Date(d.start), d.tz);
  const ahead = (Date.parse(key) - Date.parse(localDayKey(new Date(now), d.tz))) / 86_400_000;
  // começou ontem à noite e ainda não acabou
  if (ahead < 0) return "Agora";
  if (ahead < 2) return ahead ? "Amanhã" : "Hoje";
  const day = new Intl.DateTimeFormat("pt-BR", { timeZone: d.tz, weekday: "long", day: "2-digit", month: "2-digit" }).format(new Date(d.start));
  return day.charAt(0).toUpperCase() + day.slice(1);
}

const list = (names: string[]) => new Intl.ListFormat("pt-BR").format(names);
/** Lista vazia com o motivo de verdade: rede fechada ou cadastro parado não pode parecer falta de vaga */
export function noJobsText({ mode, abroad, key, cities, some }: { mode: Mode; abroad: boolean; key: string; cities: string[]; some: boolean }): string {
  if (mode === "OFF") return "A rede de motoboys está desligada agora. O que você já combinou continua valendo.";
  if (mode === "SIGNUP") return "As vagas ainda não abriram. Por enquanto, a rede só recebe cadastros.";
  if (key === "DRAFT" || key === "FIX") return "As vagas aparecem aqui quando você mandar o cadastro.";
  if (["PAUSED", "REJECTED", "REMOVED"].includes(key)) return "Você não vê vagas enquanto seu cadastro estiver assim.";
  if (abroad) return `A rede ainda não abriu em ${list(cities)}.`;
  return some ? `Nenhuma outra vaga aberta em ${list(cities)} agora.` : `Nenhuma vaga aberta em ${list(cities)} agora.`;
}
