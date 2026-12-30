import { untilText } from "@/components/site/slot/view";
import type { ChangeHours } from "@/lib/booking";
import { slotText } from "@/lib/preferred-slot";
import type { MonthOffer } from "@/lib/cart";
import { firstVisit } from "@/lib/monthly";
import type { LineType } from "@/lib/price-type";
import { slotInstant } from "@/lib/scheduled-order";
import { autoConfirms, nextSlotReminder } from "@/lib/slot-change";
import type { StoreZone } from "@/lib/store-zone";

/* Horário marcado na sacola e na tela de pedido enviado: o que dizer. Puro: as contas são as do servidor */

type Line = { priceType?: LineType | null; measure?: { weigh?: boolean } | null };

/** Esta sacola entra confirmada? O servidor decide de novo no envio */
export const bagConfirms = (o: { auto: boolean | undefined; timed: boolean; mode: string | null; leadDays: number | null; lines: readonly Line[] }): boolean =>
  autoConfirms({ booking: { mode: "TIME", step: 30, pros: [], ...(o.auto ? { auto: true as const } : {}) }, timed: o.timed, mode: o.mode, leadTimeDays: o.leadDays, items: o.lines });

/** O título do horário na sacola. Por mês, o que se escolhe é só a primeira do pacote. `timed`: a loja marca hora */
export function bagSlotText(lines: readonly { monthly?: Pick<MonthOffer, "word" | "visits"> }[], timed: boolean): string {
  const pack = lines.find((l) => l.monthly)?.monthly;
  if (!pack) return timed ? "Quando você quer ser atendido?" : "Quando você prefere?";
  const { day, prefer } = firstVisit(pack.word);
  return timed ? day : prefer;
}

const ASK_STORE = "Para remarcar ou cancelar, fale com a loja.";

/** Até quando dá para mudar neste horário (null = só falando com a loja, ou o prazo já passou) */
function until(slot: string, hours: ChangeHours | null | undefined, tz: StoreZone, now: Date): Date | null {
  const at = slotInstant(slot, tz);
  if (!hours || !at) return null;
  const end = new Date(at.getTime() - hours * 3_600_000);
  return end > now ? end : null;
}

/** Antes de enviar: a regra da loja, sem prometer o que o horário escolhido já não permite */
export function changeRuleText(o: { hours: ChangeHours | null | undefined; slot: string | null; tz: StoreZone }, now = new Date()): string {
  if (!o.hours) return ASK_STORE;
  if (o.slot && !until(o.slot, o.hours, o.tz, now)) return `Falta menos de ${o.hours} horas: para remarcar ou cancelar, fale com a loja.`;
  return `Dá para remarcar ou cancelar pelo app até ${o.hours} horas antes.`;
}

/** O que os avisos no celular fazem por este horário (marcado em cima da hora não tem lembrete) */
export function reminderText(o: { slot: string; confirmed: boolean; tz: StoreZone }, now = new Date()): string {
  const base = { status: "ACCEPTED", preferredSlot: o.slot, slotMinutes: 1, tz: o.tz, acceptedAt: now };
  const day = nextSlotReminder({ ...base, slotDayRemindedAt: null, slotHourRemindedAt: now }, now);
  const hour = nextSlotReminder({ ...base, slotDayRemindedAt: now, slotHourRemindedAt: null }, now);
  const when = [day && "na véspera", hour && "2 horas antes"].filter(Boolean).join(" e ");
  if (o.confirmed) return when ? `Lembramos ${when}, e avisamos se algo mudar.` : "Avisamos neste aparelho se algo mudar.";
  return `Avisamos quando a loja confirmar${when ? ` e lembramos ${when}` : ""}.`;
}

export type PlacedBooking = { note: string; reminder: string };

/** Depois de enviar: a frase de baixo e a do convite dos avisos */
export function placedBooking(o: { slot: string; hours: ChangeHours | null | undefined; confirmed: boolean; tz: StoreZone }, now = new Date()): PlacedBooking {
  const end = until(o.slot, o.hours, o.tz, now);
  return {
    note: !o.confirmed
      ? `Você pediu ${slotText(o.slot, now, { tz: o.tz })}. A loja confirma e você vê aqui.`
      : end
        ? `Dá para remarcar ou cancelar pelo app até ${untilText(end.toISOString(), now, o.tz)}.`
        : ASK_STORE,
    reminder: reminderText(o, now),
  };
}
