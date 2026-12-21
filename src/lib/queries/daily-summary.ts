import "server-only";
import { db } from "@/lib/db";
import { sendPushToUser } from "@/lib/push";
import { readOrderItems } from "@/lib/orders";
import { dailySummaryPush, summaryDay, topItem } from "@/lib/daily-summary";

/** aviso de rotina: o celular pode estar desligado de manhã; vale até o fim do dia */
const DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };
const BATCH = 10;
/** teto de pedidos lidos por loja para achar o mais pedido (o total vem da soma no banco) */
const ITEMS_SAMPLE = 300;

/**
 * Resumo de ontem (cron diário de manhã): para cada loja ativa com pedido ontem, cujo dono tem
 * aparelho com avisos e não desligou o resumo, manda quantos pedidos, quanto vendeu e o item
 * mais pedido. A marca `dailySummaryAt` é gravada antes do envio (uma segunda chamada no mesmo
 * dia não manda de novo) e desfeita se nada chegou por erro. `storeIds` restringe (testes).
 */
export async function sendDailySummaries({
  now = new Date(),
  storeIds,
  budgetMs = Number.POSITIVE_INFINITY,
}: { now?: Date; storeIds?: string[]; budgetMs?: number } = {}) {
  const started = Date.now();
  const { since, until } = summaryDay(now);
  const due = until; // já recebeu hoje: marca a partir da meia-noite de hoje
  const yesterday = { createdAt: { gte: since, lt: until }, status: { not: "CANCELLED" as const } };
  const stores = await db.store.findMany({
    where: {
      ...(storeIds ? { id: { in: storeIds } } : {}),
      status: "ACTIVE",
      deletedAt: null,
      isTest: false,
      dailySummary: true,
      owner: { active: true, pushSubscriptions: { some: {} } },
      orders: { some: yesterday },
      OR: [{ dailySummaryAt: null }, { dailySummaryAt: { lt: due } }],
    },
    select: { id: true, name: true, ownerId: true, dailySummaryAt: true },
  });
  const result = { sent: 0, skipped: 0, failed: 0, remaining: 0 };
  if (!stores.length) return result;

  const totals = await db.order.groupBy({
    by: ["storeId"],
    where: { ...yesterday, storeId: { in: stores.map((s) => s.id) } },
    _count: { _all: true },
    _sum: { total: true },
  });
  const byStore = new Map(totals.map((t) => [t.storeId, { orders: t._count._all, total: t._sum.total ?? 0 }]));

  async function one(s: (typeof stores)[number]) {
    if (Date.now() - started >= budgetMs) {
      result.remaining++;
      return;
    }
    const claimed = await db.store.updateMany({
      where: { id: s.id, OR: [{ dailySummaryAt: null }, { dailySummaryAt: { lt: due } }] },
      data: { dailySummaryAt: now },
    });
    if (!claimed.count) return; // outra chamada já pegou esta loja
    let delivered = false;
    try {
      const sums = byStore.get(s.id) ?? { orders: 0, total: 0 };
      const rows = await db.order.findMany({
        where: { ...yesterday, storeId: s.id },
        select: { items: true },
        orderBy: { createdAt: "desc" },
        take: ITEMS_SAMPLE,
      });
      const payload = dailySummaryPush({
        storeId: s.id,
        storeName: s.name,
        orders: sums.orders,
        total: sums.total,
        top: topItem(rows.map((r) => readOrderItems(r.items))),
      });
      const push = await sendPushToUser(s.ownerId, payload, DELIVERY);
      delivered = push.sent > 0;
      if (delivered) result.sent++;
      else if (push.errors > 0) throw new Error(`push falhou em ${push.errors} aparelho(s)`);
      else result.skipped++; // aparelhos vencidos: as inscrições já foram apagadas
    } catch (e) {
      console.error("resumo do dia", s.id, e);
      if (delivered) return;
      result.failed++;
      await db.store.updateMany({ where: { id: s.id, dailySummaryAt: now }, data: { dailySummaryAt: s.dailySummaryAt } }).catch(() => {});
    }
  }

  for (let i = 0; i < stores.length; i += BATCH) await Promise.all(stores.slice(i, i + BATCH).map(one));
  return result;
}
