import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { readOrderItems } from "./orders";
import { slotDay } from "./preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import type { CalendarOrder } from "./calendar-feed";

/** Segredo do link da agenda: 32 bytes aleatórios (43 caracteres seguros para URL) */
export const newCalendarToken = () => randomBytes(32).toString("base64url");
export const isCalendarToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

/** quantos dias para trás a agenda ainda mostra */
const PAST_DAYS = 7;
const MAX_EVENTS = 500;

/** Atendimentos aceitos com dia e período, da semana passada em diante */
export async function calendarOrders(storeId: string, now = new Date(), tz: StoreZone = DEFAULT_ZONE): Promise<CalendarOrder[]> {
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: discreetSelect });
  const discreet = discreetStore(store);
  const rows = await db.order.findMany({
    where: {
      storeId,
      status: { in: ["ACCEPTED", "READY", "COMPLETED"] },
      preferredSlot: { gte: slotDay(now, -PAST_DAYS, tz) },
    },
    orderBy: { preferredSlot: "asc" },
    take: MAX_EVENTS,
    select: {
      id: true,
      number: true,
      preferredSlot: true,
      customerName: true,
      customerPhone: true,
      address: true,
      mode: true,
      items: true,
      updatedAt: true,
      slotMinutes: true,
      professionalName: true,
    },
  });
  return rows.map((o) => ({ ...o, tz, discreet, customerName: o.customerName ?? "", customerPhone: o.customerPhone ?? "", address: o.address ?? "", items: readOrderItems(o.items) }));
}
