import "server-only";
import { db } from "@/lib/db";
import type { Counts } from "@/lib/performance";
import { getChannelSummary } from "@/lib/queries/merchant";
import type { StoreZone } from "@/lib/store-zone";

const DAY = 86_400_000;

/** Visitas, contatos, orçamentos e pedidos do período e do anterior do mesmo tamanho. Pedido cancelado não conta */
export async function getPerformance(storeId: string, days: number | null, tz: StoreZone) {
  const summary = await getChannelSummary(storeId, days, tz);
  const { since, totals, previous } = summary;
  const now = since ? { createdAt: { gte: since } } : {};
  const before = since && days ? { createdAt: { gte: new Date(since.getTime() - days * DAY), lt: since } } : null;
  const orders = (range: object) => db.order.count({ where: { storeId, channel: "APP", status: { not: "CANCELLED" }, ...range } });
  const quotes = (range: object) => db.quote.count({ where: { storeId, ...range } });
  const [o, oBefore, q, qBefore] = await Promise.all([orders(now), before && orders(before), quotes(now), before && quotes(before)]);
  const counts: Counts = {
    views: { now: totals.views, before: previous && previous.views },
    contacts: { now: totals.whatsapp + totals.phone, before: previous && previous.whatsapp + previous.phone },
    quotes: { now: q, before: qBefore },
    orders: { now: o, before: oBefore },
  };
  return { counts, totals, channels: summary.channels };
}
