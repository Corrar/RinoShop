import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { slotDay } from "./preferred-slot";
import type { SlotCounts } from "./service-agenda";

/**
 * Pedidos já feitos por período, de hoje em diante (cancelados não ocupam vaga).
 * Dentro do checkout recebe a transação, para contar junto com a gravação.
 */
export async function countSlots(tx: Prisma.TransactionClient | typeof db, storeId: string, now = new Date()): Promise<SlotCounts> {
  const rows = await tx.order.groupBy({
    by: ["preferredSlot"],
    where: { storeId, status: { not: "CANCELLED" }, preferredSlot: { gte: slotDay(now) } },
    _count: { _all: true },
  });
  const out: SlotCounts = {};
  for (const r of rows) if (r.preferredSlot) out[r.preferredSlot] = r._count._all;
  return out;
}
