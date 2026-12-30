import "server-only";
import type { Prisma } from "@prisma/client";
import { classBusy, weeklyBusy } from "./agenda-fixed";
import { busyPros, DEFAULT_SLOT_MINUTES, parseBooking, toMinutes, type Busy } from "./booking";
import { windowOf } from "./calendar-grid";
import { CLASS_FORMAT } from "./class-format";
import { db } from "./db";
import { BOOKING_DAYS_AHEAD, parseSlot, slotDay } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

/** Pedidos de hoje em diante marcados por período (não ocupam horário marcado) */
export async function futurePeriodOrders(storeId: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE): Promise<number> {
  const rows = await db.order.findMany({
    where: { storeId, status: { notIn: ["CANCELLED", "COMPLETED"] }, preferredSlot: { gte: slotDay(now, 0, tz) } },
    select: { preferredSlot: true },
    take: 500,
  });
  return rows.filter((r) => parseSlot(r.preferredSlot)?.period !== undefined).length;
}

/** até onde o cliente enxerga a agenda: bloqueio longo e horário que se repete não precisam ser abertos além disso */
const HORIZON = BOOKING_DAYS_AHEAD + 1;

/**
 * Tudo que ocupa a agenda de hoje em diante: atendimentos com hora marcada (cancelados liberam o horário),
 * consultas marcadas pela loja, bloqueios dela, o que é ocupado toda semana, as turmas (no professor delas) e as aulas individuais (do pacote e experimentais). Pedido
 * antigo por período não ocupa horário. Dentro do checkout recebe a transação. `except`: o que está sendo remarcado
 * não atrapalha ele mesmo; `days`: quantos dias abrir, contando hoje, quando se marca além do limite do cliente.
 */
export async function busyBlocks(
  tx: Prisma.TransactionClient | typeof db,
  storeId: string,
  now = new Date(),
  tz: StoreZone = DEFAULT_ZONE,
  { days = HORIZON, ...except }: { orderId?: string; lessonId?: string; visitId?: string; days?: number } = {},
): Promise<Busy[]> {
  const today = slotDay(now, 0, tz);
  const slot = { gte: today };
  const who = { professionalId: true, professionalName: true } as const;
  // em fila: dentro de uma transação as consultas dividem a mesma conexão
  const store = await tx.store.findUnique({ where: { id: storeId }, select: { booking: true } });
  const orders = await tx.order.findMany({
    where: { storeId, status: { not: "CANCELLED" }, preferredSlot: slot, ...(except.orderId ? { id: { not: except.orderId } } : {}) },
    select: { preferredSlot: true, slotMinutes: true, ...who },
  });
  const lessons = await tx.courseLesson.findMany({
    // dentro da turma, quem ocupa é a turma
    where: { storeId, classId: null, status: { not: "CANCELLED" }, slot, ...(except.lessonId ? { id: { not: except.lessonId } } : {}) },
    select: { slot: true, minutes: true, ...who },
  });
  const visits = await tx.storeVisit.findMany({
    where: { storeId, status: { not: "CANCELLED" }, slot, ...(except.visitId ? { id: { not: except.visitId } } : {}) },
    select: { slot: true, minutes: true, ...who },
  });
  const blocks = await tx.agendaBlock.findMany({ where: { storeId, endDay: { gte: today } }, select: { day: true, endDay: true, start: true, end: true, proId: true } });
  const weekly = await tx.agendaWeekly.findMany({ where: { storeId, OR: [{ endsOn: null }, { endsOn: { gte: today } }] }, select: { days: true, start: true, end: true, proId: true, startsOn: true, endsOn: true } });
  const { pros } = parseBooking(store?.booking);
  const classes = await tx.courseClass.findMany({ where: { storeId, ...CLASS_FORMAT, ...(pros.length ? { teacher: { not: "" } } : {}) }, select: { days: true, start: true, end: true, teacher: true, startsOn: true } });

  const open = blocks.length + weekly.length + classes.length ? windowOf(today, days) : [];
  const out: Busy[] = [];
  const rows = [
    ...orders.map((o) => ({ ...o, slot: o.preferredSlot, minutes: o.slotMinutes })),
    ...lessons,
    ...visits,
  ];
  for (const r of rows) {
    const s = parseSlot(r.slot);
    if (!s || s.time === undefined) continue;
    const start = toMinutes(s.time);
    const end = start + (r.minutes && r.minutes > 0 ? r.minutes : DEFAULT_SLOT_MINUTES);
    for (const pro of busyPros(r.professionalId, r.professionalName, pros)) out.push({ day: s.day, start, end, pro });
  }
  for (const day of open) for (const b of blocks) if (b.day <= day && day <= b.endDay) out.push({ day, start: b.start, end: b.end, pro: b.proId });
  return [...out, ...weeklyBusy(weekly, open), ...classBusy(classes, pros, open)];
}
