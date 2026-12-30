import "server-only";
import { db } from "@/lib/db";
import { sendPushToUser } from "@/lib/push";
import { readOrderItems } from "@/lib/orders";
import { STORE_ZONES, zoneStoreWhere, type StoreZone } from "@/lib/store-zone";
import { clientsTodayPush, dailySummaryPush, summaryDay, topItem } from "@/lib/daily-summary";
import { clientsReady } from "@/lib/clients/secret";
import { getClientsToday } from "./merchant";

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
 * Quem tem fichas de pacientes recebe no lugar o dia de hoje: quantas consultas e quantos para chamar de volta, os
 * mesmos números do Início.
 */
export async function sendDailySummaries({
  now = new Date(),
  storeIds,
  budgetMs = Number.POSITIVE_INFINITY,
}: { now?: Date; storeIds?: string[]; budgetMs?: number } = {}) {
  const started = Date.now();
  const result = { sent: 0, skipped: 0, failed: 0, remaining: 0 };
  // o dia de ontem é no relógio de cada loja: uma volta por fuso
  for (const tz of STORE_ZONES) await sendZone(tz, now, storeIds, () => Date.now() - started >= budgetMs, result);
  return result;
}

async function sendZone(
  tz: StoreZone,
  now: Date,
  storeIds: string[] | undefined,
  outOfTime: () => boolean,
  result: { sent: number; skipped: number; failed: number; remaining: number },
) {
  const { since, until } = summaryDay(now, tz);
  const due = until; // já recebeu hoje: marca a partir da meia-noite de hoje
  const yesterday = { createdAt: { gte: since, lt: until }, status: { not: "CANCELLED" as const } };
  const stores = await db.store.findMany({
    where: {
      ...(storeIds ? { id: { in: storeIds } } : {}),
      ...zoneStoreWhere(tz),
      status: "ACTIVE",
      deletedAt: null,
      isTest: false,
      dailySummary: true,
      owner: { active: true, pushSubscriptions: { some: {} } },
      AND: [{ OR: [{ orders: { some: yesterday } }, ...(clientsReady() ? [{ clientsTermsAt: { not: null } }] : [])] }, { OR: [{ dailySummaryAt: null }, { dailySummaryAt: { lt: due } }] }],
    },
    select: { id: true, name: true, ownerId: true, dailySummaryAt: true, clientsTermsAt: true },
  });
  if (!stores.length) return;

  const totals = await db.order.groupBy({
    by: ["storeId"],
    where: { ...yesterday, storeId: { in: stores.map((s) => s.id) } },
    _count: { _all: true },
    _sum: { total: true },
  });
  const byStore = new Map(totals.map((t) => [t.storeId, { orders: t._count._all, total: t._sum.total ?? 0 }]));

  async function yesterdayPush(s: (typeof stores)[number]) {
    const sums = byStore.get(s.id) ?? { orders: 0, total: 0 };
    const rows = await db.order.findMany({
      where: { ...yesterday, storeId: s.id },
      select: { items: true },
      orderBy: { createdAt: "desc" },
      take: ITEMS_SAMPLE,
    });
    return dailySummaryPush({
      storeId: s.id,
      storeName: s.name,
      orders: sums.orders,
      total: sums.total,
      top: topItem(rows.map((r) => readOrderItems(r.items))),
    });
  }

  async function one(s: (typeof stores)[number]) {
    if (outOfTime()) {
      result.remaining++;
      return;
    }
    const day =
      s.clientsTermsAt && clientsReady()
        ? await getClientsToday(s.id, tz, now).catch((e) => {
            // só o código: a mensagem poderia trazer a pessoa
            console.error("resumo do dia: consultas", s.id, (e as { code?: string })?.code ?? "erro");
            return null;
          })
        : null;
    const today = day && clientsTodayPush({ storeId: s.id, storeName: s.name, visits: day.visits, back: day.back });
    if (!today && !byStore.has(s.id)) return; // nada hoje e nada ontem
    const claimed = await db.store.updateMany({
      where: { id: s.id, OR: [{ dailySummaryAt: null }, { dailySummaryAt: { lt: due } }] },
      data: { dailySummaryAt: now },
    });
    if (!claimed.count) return; // outra chamada já pegou esta loja
    let delivered = false;
    try {
      const push = await sendPushToUser(s.ownerId, today ?? (await yesterdayPush(s)), DELIVERY);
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
}
