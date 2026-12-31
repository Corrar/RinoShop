import "server-only";
import { storeZone } from "@/lib/store-zone";
import { isTimedSlot, orderSlotText } from "@/lib/preferred-slot";
import { db } from "@/lib/db";
import { storeKindOf } from "@/lib/verticals";
import { liveOrders, scheduledAhead } from "@/lib/home-personal-rules";

/**
 * Início personalizado (com login): pedido em andamento.
 * Dado de uma pessoa: nunca passa pelo memo das consultas públicas.
 */

/** Quantos pedidos recentes olhar (o índice userId+createdAt cobre) */
const LOOKBACK = 60;

export type HomeLiveOrder = {
  id: string;
  number: number | null;
  status: string;
  mode: string | null;
  leadTimeDays: number | null;
  /** pedido agendado: "amanhã, às 18:30" */
  scheduledWhen: string | null;
  /** agendado que ainda espera a hora: "Agendado" vira "Em preparo" perto dela */
  scheduledAhead: boolean;
  /** loja de serviço: atendimento no lugar de entrega e retirada */
  service: boolean;
  store: { name: string; logoUrl: string | null; brandColor: string | null };
};

export async function getHomeLive(userId: string, now = new Date()): Promise<HomeLiveOrder[]> {
  const rows = await db.order.findMany({
    where: { userId, hiddenAt: null },
    orderBy: { createdAt: "desc" },
    take: LOOKBACK,
    select: {
      id: true,
      number: true,
      status: true,
      mode: true,
      channel: true,
      leadTimeDays: true,
      preferredSlot: true,
      slotMinutes: true,
      professionalName: true,
      createdAt: true,
      store: { select: { name: true, logoUrl: true, brandColor: true, state: true, offersServices: true, category: { select: { slug: true } } } },
    },
  });
  const orders = rows.map((o) => ({ ...o, tz: storeZone(o.store.state) }));
  return liveOrders(orders, now).map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    mode: o.mode,
    leadTimeDays: o.leadTimeDays,
    scheduledWhen: isTimedSlot(o.preferredSlot) ? orderSlotText(o, now) : null,
    scheduledAhead: scheduledAhead(o, now),
    service: storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices }) === "service",
    store: o.store,
  }));
}
