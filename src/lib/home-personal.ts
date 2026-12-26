import "server-only";
import { storeZone } from "@/lib/store-zone";
import { isTimedSlot, orderSlotText } from "@/lib/preferred-slot";
import { db } from "@/lib/db";
import { listingStoreWhere } from "@/lib/city";
import { readOrderItems } from "@/lib/orders";
import { storeCardSelectFull, toStoreCard, type StoreCardData } from "@/lib/queries/public";
import type { ServedCity } from "@/lib/served-cities";
import { storeKindOf } from "@/lib/verticals";
import { itemsSummary, liveOrders, pickReorders, scheduledAhead } from "@/lib/home-personal-rules";

/**
 * Início personalizado (com login): pedido em andamento e "Peça de novo".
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

export type HomeReorder = { orderId: string; items: string; store: StoreCardData };

export async function getHomePersonal(userId: string, city: ServedCity, now = new Date()): Promise<{ live: HomeLiveOrder[]; reorders: HomeReorder[] }> {
  const rows = await db.order.findMany({
    where: { userId, hiddenAt: null },
    orderBy: { createdAt: "desc" },
    take: LOOKBACK,
    select: {
      id: true,
      storeId: true,
      number: true,
      status: true,
      mode: true,
      channel: true,
      leadTimeDays: true,
      preferredSlot: true,
      slotMinutes: true,
      professionalName: true,
      createdAt: true,
      items: true,
      store: { select: { name: true, logoUrl: true, brandColor: true, state: true, offersServices: true, category: { select: { slug: true } } } },
    },
  });
  if (!rows.length) return { live: [], reorders: [] };
  const orders = rows.map((o) => ({ ...o, tz: storeZone(o.store.state), items: readOrderItems(o.items) }));

  const storeIds = [...new Set(orders.map((o) => o.storeId))];
  const stores = await db.store.findMany({
    where: { AND: [await listingStoreWhere(city), { id: { in: storeIds } }] },
    select: storeCardSelectFull(now),
  });
  const cards = new Map(stores.map((s) => [s.id, toStoreCard(s, now)]));

  return {
    live: liveOrders(orders, now).map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      mode: o.mode,
      leadTimeDays: o.leadTimeDays,
      scheduledWhen: isTimedSlot(o.preferredSlot) ? orderSlotText(o, now) : null,
      scheduledAhead: scheduledAhead(o, now),
      service: storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices }) === "service",
      store: o.store,
    })),
    reorders: pickReorders(orders, new Set(cards.keys())).map((o) => ({
      orderId: o.id,
      items: itemsSummary(o.items),
      store: cards.get(o.storeId)!,
    })),
  };
}
