import type { Booking } from "./booking";
import type { LineType } from "./price-type";
import { isTimedSlot } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import type { StoreZone } from "./store-zone";

/**
 * Agenda que anda sozinha: o que entra confirmado, até quando o cliente remarca ou cancela, e a hora dos
 * lembretes. Puro: a tela e o servidor usam as mesmas contas.
 */

/** remarcações por pedido; depois disso, só cancelar ou falar com a loja */
export const MAX_SLOT_MOVES = 3;
/** horários futuros em aberto por pessoa na mesma loja, quando a loja confirma sozinha */
export const MAX_OPEN_SLOTS = 5;

const HOUR = 3_600_000;

type AutoItem = { priceType?: LineType | null; measure?: { weigh?: boolean } | null };

/** Horário marcado, no local, com preço e sem encomenda: não há o que a loja combinar antes */
export function autoConfirms(o: { booking: Booking; timed: boolean; mode: string | null | undefined; leadTimeDays: number | null | undefined; items: readonly AutoItem[] }): boolean {
  return (
    o.booking.auto === true &&
    o.booking.mode === "TIME" &&
    o.timed &&
    o.mode === "PICKUP" &&
    !o.leadTimeDays &&
    o.items.every((i) => i.priceType !== "QUOTE" && !i.measure?.weigh)
  );
}

type Slotted = { status: string; preferredSlot: string | null; slotMinutes: number | null; tz?: StoreZone };

/** O que o cliente pode mudar: até quando (ISO), quantas trocas restam e o prazo da loja em horas */
export type SlotChange = { until: string; movesLeft: number; hours: number };

/** null = só falando com a loja */
export function slotChange(o: Slotted & { slotMoves: number; pixClaimedAt: Date | null; paidAt: Date | null }, booking: Booking): SlotChange | null {
  if (!booking.changeHours || booking.mode !== "TIME") return null;
  if (!["NEW", "ACCEPTED"].includes(o.status) || !o.slotMinutes || !isTimedSlot(o.preferredSlot)) return null;
  // dinheiro no meio: cancelar envolve devolver, e isso é com a loja
  if (o.pixClaimedAt || o.paidAt) return null;
  const at = slotInstant(o.preferredSlot, o.tz)!;
  return { until: new Date(at.getTime() - booking.changeHours * HOUR).toISOString(), movesLeft: Math.max(0, MAX_SLOT_MOVES - o.slotMoves), hours: booking.changeHours };
}

export const changeOpen = (c: SlotChange | null | undefined, now = new Date()): boolean => Boolean(c) && now.getTime() <= new Date(c!.until).getTime();

/** véspera e duas horas antes; quem marcou em cima da hora não precisa ser lembrado do que acabou de fazer */
const REMINDERS = [
  { kind: "day", before: 24 * HOUR, booked: 26 * HOUR },
  { kind: "hour", before: 2 * HOUR, booked: 3 * HOUR },
] as const;
export type SlotReminderKind = (typeof REMINDERS)[number]["kind"];

type Reminded = Slotted & { acceptedAt: Date | null; slotDayRemindedAt: Date | null; slotHourRemindedAt: Date | null };

function reminders(o: Reminded) {
  if (o.status !== "ACCEPTED" || !o.slotMinutes || !o.acceptedAt) return [];
  const at = slotInstant(o.preferredSlot, o.tz)?.getTime();
  if (at === undefined) return [];
  return REMINDERS.filter((r) => !(r.kind === "day" ? o.slotDayRemindedAt : o.slotHourRemindedAt) && at - o.acceptedAt!.getTime() > r.booked).map((r) => ({
    kind: r.kind,
    from: at - r.before,
    // a véspera perde o sentido quando já é hora do outro
    to: r.kind === "day" ? at - 2 * HOUR : at,
  }));
}

/** O lembrete que vale mandar agora */
export const dueSlotReminder = (o: Reminded, now = new Date()): SlotReminderKind | null =>
  reminders(o).find((r) => r.from <= now.getTime() && now.getTime() < r.to)?.kind ?? null;

/** Quando será o próximo (para marcar na fila) */
export function nextSlotReminder(o: Reminded, now = new Date()): Date | null {
  const next = reminders(o).find((r) => r.from > now.getTime());
  return next ? new Date(next.from) : null;
}
