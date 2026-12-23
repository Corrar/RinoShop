import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { periodOfTime } from "./booking";
import { parseSlot, slotDay } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import type { SlotCounts } from "./service-agenda";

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
