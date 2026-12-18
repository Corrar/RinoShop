import "server-only";
import { db } from "@/lib/db";
import { sendPushToUser } from "@/lib/push";
import { readinessCounts } from "@/lib/queries/readiness";
import { checklistItems } from "@/lib/store-readiness";
import { DIGEST_MIN_GAP_MS, digestWeek, weeklyDigestPush, type WeekStats } from "@/lib/weekly-digest";

/** aviso de rotina: o celular pode estar desligado de manhã; vale até o fim do dia */
const DIGEST_DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };
const BATCH = 10;

/**
 * Lembrete semanal (cron de segunda): para cada loja ativa cujo dono tem aparelho com avisos,
 * manda os números da semana e o próximo passo. A marca `weeklyDigestAt` é gravada antes do
 * envio (o cron repetido não manda duas vezes) e desfeita se o envio der erro.
 * `storeIds` restringe às lojas dadas (testes).
 */
export async function sendWeeklyDigests({ now = new Date(), storeIds }: { now?: Date; storeIds?: string[] } = {}) {
  const { since, until } = digestWeek(now);
  const due = new Date(now.getTime() - DIGEST_MIN_GAP_MS);
  const stores = await db.store.findMany({
    where: {
      ...(storeIds ? { id: { in: storeIds } } : {}),
      status: "ACTIVE",
      deletedAt: null,
      owner: { active: true, pushSubscriptions: { some: {} } },
      OR: [{ weeklyDigestAt: null }, { weeklyDigestAt: { lt: due } }],
    },
    select: {
      id: true,
      name: true,
      ownerId: true,
      weeklyDigestAt: true,
      loyaltyEnabled: true,
      logoUrl: true,
      coverUrl: true,
      description: true,
      openingHours: true,
      catalogOnRequest: true,
    },
  });
  const result = { sent: 0, skipped: 0, failed: 0 };
  if (!stores.length) return result;

  const ids = stores.map((s) => s.id);
  const inWeek = { storeId: { in: ids }, createdAt: { gte: since, lt: until } };
  const byStore = { by: ["storeId"] as ["storeId"], _count: { _all: true } as const };
  const [views, contacts, orders, counts] = await Promise.all([
    db.storeEvent.groupBy({ ...byStore, where: { ...inWeek, type: "VIEW" } }),
    // contato direto: WhatsApp fora do botão que manda o pedido, e telefone
    db.storeEvent.groupBy({
      ...byStore,
      where: {
        ...inWeek,
        OR: [{ type: "PHONE_CLICK" }, { type: "WHATSAPP_CLICK", OR: [{ refId: null }, { refId: { not: "order" } }] }],
      },
    }),
    db.order.groupBy({ ...byStore, where: { ...inWeek, status: { not: "CANCELLED" } } }),
    readinessCounts(ids, now),
  ]);
  const index = (rows: { storeId: string; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.storeId, r._count._all]));
  const [v, c, o] = [views, contacts, orders].map(index);

  async function one(s: (typeof stores)[number]) {
    const claimed = await db.store.updateMany({
      where: { id: s.id, OR: [{ weeklyDigestAt: null }, { weeklyDigestAt: { lt: due } }] },
      data: { weeklyDigestAt: now },
    });
    if (!claimed.count) return; // outra chamada do cron já pegou esta loja
    try {
      const stats: WeekStats = { views: v.get(s.id) ?? 0, contacts: c.get(s.id) ?? 0, orders: o.get(s.id) ?? 0 };
      const { items } = checklistItems(s, counts.get(s.id) ?? { products: 0, withPhoto: 0, coupons: 0, shared: false });
      const payload = weeklyDigestPush({ storeId: s.id, storeName: s.name, stats, items, loyaltyEnabled: s.loyaltyEnabled });
      const push = await sendPushToUser(s.ownerId, payload, DIGEST_DELIVERY);
      if (push.sent > 0) result.sent++;
      else result.skipped++; // aparelhos vencidos: as inscrições já foram apagadas
    } catch (e) {
      console.error("lembrete semanal", s.id, e);
      result.failed++;
      // desfaz a marca para a próxima chamada tentar de novo
      await db.store.updateMany({ where: { id: s.id, weeklyDigestAt: now }, data: { weeklyDigestAt: s.weeklyDigestAt } }).catch(() => {});
    }
  }

  for (let i = 0; i < stores.length; i += BATCH) await Promise.all(stores.slice(i, i + BATCH).map(one));
  return result;
}
