import "server-only";
import type { Prisma } from "@prisma/client";
import { busyPros, DEFAULT_SLOT_MINUTES, parseBooking, toMinutes, type Busy } from "./booking";
import { db } from "./db";
import { parseSlot, slotDay } from "./preferred-slot";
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

/**
 * Atendimentos com hora marcada de hoje em diante (cancelados liberam o horário).
 * Pedido antigo por período não ocupa horário. Dentro do checkout recebe a transação.
 */
export async function busyBlocks(tx: Prisma.TransactionClient | typeof db, storeId: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE): Promise<Busy[]> {
  const store = await tx.store.findUnique({ where: { id: storeId }, select: { booking: true } });
  const { pros } = parseBooking(store?.booking);
  const rows = await tx.order.findMany({
    where: { storeId, status: { not: "CANCELLED" }, preferredSlot: { gte: slotDay(now, 0, tz) } },
    select: { preferredSlot: true, slotMinutes: true, professionalId: true, professionalName: true },
  });
  const out: Busy[] = [];
  for (const r of rows) {
    const s = parseSlot(r.preferredSlot);
    if (!s || s.time === undefined) continue;
    const start = toMinutes(s.time);
    const end = start + (r.slotMinutes && r.slotMinutes > 0 ? r.slotMinutes : DEFAULT_SLOT_MINUTES);
    for (const pro of busyPros(r.professionalId, r.professionalName, pros)) out.push({ day: s.day, start, end, pro });
  }
  return out;
}
