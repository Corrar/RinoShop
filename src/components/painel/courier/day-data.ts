import "server-only";
import { momentText } from "@/components/motoboy/text";
import type { DayView } from "@/lib/courier/deal-view";
import { localDayKey } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";
import type { DayCardData } from "./day-card";

const HOUR = 3_600_000;

const hhmm = (d: Date, tz: StoreZone) => d.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
/** dia que ficou sem motoboy: o formulário abre com a mesma data e horário. "Chamar agora" só para começar em até 3 horas */
function refillLink(d: DayView, now: Date, tz: StoreZone): string | null {
  const start = new Date(d.start), end = new Date(d.end);
  if (d.stage !== "CANCELLED" || d.cancelled?.kind === "REPLACED" || end <= now) return null;
  const q = new URLSearchParams({ dia: localDayKey(start, tz), de: hhmm(start, tz), ate: hhmm(end, tz) });
  if (start.getTime() - now.getTime() <= 3 * HOUR) q.set("agora", "1");
  return `/painel/motoboys/nova?${q}`;
}

/** Dia pronto para o cartão: com a hora do servidor e as datas já escritas no relógio da loja */
export function dayCard(d: DayView, who: { dealId: string; profileId: string | null; name: string; photo: string | null; phone: string | null }, now: Date, tz: StoreZone): DayCardData {
  const left = Date.parse(d.start) - now.getTime();
  const at = (iso: string) => momentText(iso, now.toISOString(), tz);
  return {
    // no dia, "hoje" diz mais que a data
    ...d, ...who, when: localDayKey(new Date(d.start), tz) === localDayKey(now, tz) ? d.when.replace(/^[^,]+, \d\d\/\d\d/, "hoje") : d.when, now: now.toISOString(), refill: refillLink(d, now, tz), soon: d.stage === "BOOKED" && !d.goingAt && left <= HOUR && now < new Date(d.end),
    dates: { due: d.pay && !d.pay.paidAt ? at(d.pay.dueAt).replace(/ (às|à) .*/, "") : null, noShowUntil: d.noShow ? at(d.noShow.answerUntil) : null },
  };
}

/** "2026-12-26T…" → "26/12/2026", no relógio da loja */
export const dateText = (iso: string, tz: StoreZone) => localDayKey(new Date(iso), tz).split("-").reverse().join("/");
