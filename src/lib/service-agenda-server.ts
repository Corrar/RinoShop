import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { openIntervals, periodOfTime } from "./booking";
import { weekdayOf } from "./calendar-grid";
import { weeklyBusy } from "./agenda-fixed";
import { parseSlot, periodOver, slotDay, slotDays } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { AGENDA_PERIODS, periodShut, type ClosedPeriods, type SlotCounts } from "./service-agenda";

/**
 * Pedidos já feitos por período, de hoje em diante (cancelados não ocupam vaga).
 * Pedido com hora marcada (a loja voltou para a agenda por período) conta no período em que cai.
 * Dentro do checkout recebe a transação, para contar junto com a gravação.
 */
export async function countSlots(tx: Prisma.TransactionClient | typeof db, storeId: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE): Promise<SlotCounts> {
  const rows = await tx.order.groupBy({
    by: ["preferredSlot"],
    where: { storeId, status: { not: "CANCELLED" }, preferredSlot: { gte: slotDay(now, 0, tz) } },
    _count: { _all: true },
  });
  const out: SlotCounts = {};
  for (const r of rows) {
    const s = parseSlot(r.preferredSlot);
    if (!s) continue;
    const key = `${s.day}|${s.time === undefined ? s.period : periodOfTime(s.time)}`;
    out[key] = (out[key] ?? 0) + r._count._all;
  }
  return out;
}

/**
 * Períodos que a loja fechou na Agenda ("Dia fechado", férias, um horário toda semana). Só em quem tem a agenda por hora,
 * onde a tela diz que ninguém consegue marcar: no quadro por período, o que a loja anota é gente marcada por fora.
 */
export async function closedPeriods(
  tx: Prisma.TransactionClient | typeof db,
  store: { id: string; openingHours: string; /** hora marcada ligada, ou fichas */ byHour: boolean },
  now = new Date(),
  tz: StoreZone = DEFAULT_ZONE,
): Promise<ClosedPeriods> {
  const out = new Set<string>();
  if (!store.byHour) return out;
  const days = slotDays(now, tz).map((d) => d.day);
  const blocks = await tx.agendaBlock.findMany({ where: { storeId: store.id, proId: null, endDay: { gte: days[0] }, day: { lte: days[days.length - 1] } }, select: { day: true, endDay: true, start: true, end: true } });
  const weekly = await tx.agendaWeekly.findMany({ where: { storeId: store.id, proId: null, OR: [{ endsOn: null }, { endsOn: { gte: days[0] } }] }, select: { days: true, start: true, end: true, proId: true, startsOn: true, endsOn: true } });
  const fixed = weeklyBusy(weekly, days);
  for (const day of days) {
    const spans = [...blocks.filter((b) => b.day <= day && day <= b.endDay), ...fixed.filter((b) => b.day === day)].map((b) => [b.start, b.end] as const);
    if (!spans.length) continue;
    const open = openIntervals(store.openingHours, weekdayOf(day));
    const shut = AGENDA_PERIODS.filter((p) => periodShut(spans, p, open));
    for (const p of shut) out.add(`${day}|${p}`);
    // "qualquer horário" precisa de algum período que ainda vá acontecer
    if (AGENDA_PERIODS.every((p) => shut.includes(p) || periodOver(day, p, now, tz))) out.add(`${day}|ANY`);
  }
  return out;
}
