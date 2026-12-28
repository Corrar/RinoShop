import "server-only";
import { cartItemsText, isDiscreetStore } from "./cart-reminder-rules";
import { OPEN_ORDER_STATUS } from "./constants";
import { db } from "./db";
import { helloName } from "./first-name";
import { deliverPush } from "./push";
import { RETURN_DAYS } from "./service-product";

/**
 * "Hora de voltar?": passados os dias do serviço (Product.returnDays), lembra quem foi atendido, uma vez por
 * pedido. Vai por notificação a quem ligou o aviso daquele atendimento; os outros aparecem na Agenda, para a loja
 * mandar no WhatsApp. Sem e-mail: seria propaganda.
 */
const DAY_MS = 86_400_000;
/** passado esse tanto do prazo, o lembrete já não faz sentido e as inscrições saem */
const KEEP_MS = 14 * DAY_MS;
const LONGEST_MS = Math.max(...RETURN_DAYS) * DAY_MS;
const SHORTEST_MS = Math.min(...RETURN_DAYS) * DAY_MS;
/** aviso de rotina: vale até o fim do dia, sem acordar ninguém */
const DELIVERY = { ttl: 12 * 3600, urgency: "normal" as const };
const activeStore = { status: "ACTIVE" as const, deletedAt: null };

const watchSelect = { id: true, endpoint: true, p256dh: true, auth: true } as const;
const lineSelect = { name: true, product: { select: { returnDays: true } } } as const;

/** O serviço que volta primeiro manda no prazo do pedido */
function returnAt(o: { completedAt: Date | null; lines: { product: { returnDays: number | null } | null }[] }): { days: number; at: number } | null {
  const days = o.lines.flatMap((l) => l.product?.returnDays ?? []);
  if (!o.completedAt || !days.length) return null;
  const first = Math.min(...days);
  return { days: first, at: o.completedAt.getTime() + first * DAY_MS };
}

/** Quem já marcou de novo não precisa do lembrete: outro pedido mais novo, em aberto ou concluído depois */
async function alreadyBack(rows: { id: string; storeId: string; userId: string | null; customerPhone: string; createdAt: Date; completedAt: Date | null }[]): Promise<Set<string>> {
  if (!rows.length) return new Set();
  const users = rows.flatMap((r) => r.userId ?? []);
  const phones = rows.map((r) => r.customerPhone).filter(Boolean);
  const others = await db.order.findMany({
    where: {
      storeId: { in: [...new Set(rows.map((r) => r.storeId))] },
      status: { not: "CANCELLED" },
      AND: [
        { OR: [{ userId: { in: users } }, { customerPhone: { in: phones } }] },
        {
          OR: [
            { status: { in: OPEN_ORDER_STATUS } },
            { createdAt: { gt: new Date(Math.min(...rows.map((r) => r.createdAt.getTime()))) } },
            { completedAt: { gt: new Date(Math.min(...rows.map((r) => r.completedAt!.getTime()))) } },
          ],
        },
      ],
    },
    select: { id: true, storeId: true, userId: true, customerPhone: true, status: true, createdAt: true, completedAt: true },
  });
  const back = (r: (typeof rows)[number]) =>
    others.some(
      (x) =>
        x.id !== r.id &&
        x.storeId === r.storeId &&
        ((r.userId !== null && x.userId === r.userId) || (r.customerPhone !== "" && x.customerPhone === r.customerPhone)) &&
        // entre dois concluídos vale o último atendimento, não o último pedido: senão um cala o outro e ninguém é lembrado
        (OPEN_ORDER_STATUS.includes(x.status) || (x.completedAt ?? x.createdAt) > r.completedAt!),
    );
  return new Set(rows.filter(back).map((r) => r.id));
}

async function dueRows(storeId: string | null, now: Date) {
  const t = now.getTime();
  const rows = await db.order.findMany({
    where: {
      ...(storeId ? { storeId } : {}),
      channel: "APP",
      status: "COMPLETED",
      returnRemindedAt: null,
      completedAt: { gte: new Date(t - LONGEST_MS - KEEP_MS), lte: new Date(t - SHORTEST_MS) },
      lines: { some: { product: { returnDays: { not: null } } } },
      store: activeStore,
      // a rotina só fala com quem ligou o aviso; a Agenda mostra os outros
      watches: storeId ? { none: {} } : { some: {} },
    },
    orderBy: { completedAt: "asc" },
    select: {
      id: true,
      number: true,
      storeId: true,
      userId: true,
      customerName: true,
      customerPhone: true,
      createdAt: true,
      completedAt: true,
      lines: { select: lineSelect },
      watches: { select: watchSelect },
      store: { select: { name: true, slug: true, serviceKind: true, category: { select: { slug: true } }, extraCategory: { select: { slug: true } } } },
    },
  });
  const due = rows.flatMap((o) => {
    const r = returnAt(o);
    return r && r.at <= t && t < r.at + KEEP_MS ? [{ ...o, days: r.days }] : [];
  });
  const back = await alreadyBack(due);
  return due.filter((o) => !back.has(o.id));
}

export type ReturnDue = {
  orderId: string;
  number: number | null;
  name: string;
  phone: string;
  /** "Manicure e pedicure" */
  service: string;
  /** dias desde o atendimento, pela regra do serviço */
  days: number;
  completedAt: Date;
  /** conversa pronta para o WhatsApp */
  text: string;
};

/**
 * Quem já está na hora de voltar. Com a loja: os que ela lembra pelo WhatsApp (sem aparelho inscrito), para a
 * Agenda. Sem loja (null): os que a rotina avisa por notificação, de todas as lojas.
 */
export async function returnsDue(storeId: string | null, now = new Date()): Promise<ReturnDue[]> {
  return (await dueRows(storeId, now)).flatMap((o) => {
    // conta apagada: não há com quem falar
    if (storeId && !o.customerPhone) return [];
    const service = cartItemsText([...new Set(o.lines.filter((l) => l.product?.returnDays).map((l) => l.name))]);
    return [
      {
        orderId: o.id,
        number: o.number,
        name: o.customerName,
        phone: o.customerPhone,
        service,
        days: o.days,
        completedAt: o.completedAt!,
        text: `${helloName(o.customerName)} Aqui é ${o.store.name}. Já faz ${Math.floor((now.getTime() - o.completedAt!.getTime()) / DAY_MS)} dias do seu atendimento${service ? ` (${service})` : ""}. Quer marcar o próximo?`,
      },
    ];
  });
}

/** A loja já chamou esta pessoa no WhatsApp: sai da lista. false = não é desta loja ou já tinha saído */
export async function markReturnSent(storeId: string, orderId: string, now = new Date()): Promise<boolean> {
  return (await db.order.updateMany({ where: { id: orderId, storeId, status: "COMPLETED", returnRemindedAt: null }, data: { returnRemindedAt: now } })).count > 0;
}

/**
 * Rotina diária. A marca é gravada antes do envio (duas rodadas juntas não avisam duas vezes) e sai se nada foi
 * entregue. Depois do lembrete, ou 14 dias depois do prazo, as inscrições do pedido são apagadas.
 * `storeIds` restringe às lojas dadas (testes).
 */
export async function sendReturnReminders({ now = new Date(), budgetMs = Number.POSITIVE_INFINITY, storeIds }: { now?: Date; budgetMs?: number; storeIds?: string[] } = {}) {
  const started = Date.now();
  const result = { sent: 0, failed: 0, removed: 0, pruned: 0, remaining: 0 };
  const rows = (await dueRows(null, now)).filter((o) => !storeIds || storeIds.includes(o.storeId));
  for (const [i, o] of rows.entries()) {
    if (Date.now() - started > budgetMs) {
      result.remaining = rows.length - i;
      break;
    }
    const claimed = await db.order.updateMany({ where: { id: o.id, returnRemindedAt: null }, data: { returnRemindedAt: now } });
    if (!claimed.count) continue;
    const unmark = () => db.order.updateMany({ where: { id: o.id, returnRemindedAt: now }, data: { returnRemindedAt: null } });
    const discreet = isDiscreetStore({ categorySlug: o.store.category.slug, extraCategorySlug: o.store.extraCategory?.slug ?? null, serviceKind: o.store.serviceKind });
    try {
      const { sent, dead } = await deliverPush(
        o.watches,
        {
          title: discreet ? "Hora de voltar?" : `Hora de voltar? · ${o.store.name}`,
          body: `Já faz ${Math.floor((now.getTime() - o.completedAt!.getTime()) / DAY_MS)} dias do seu atendimento. Toque para marcar o próximo.`,
          url: `/loja/${o.store.slug}`,
          tag: `volta-${o.id}`,
          quiet: true,
          calm: true,
        },
        DELIVERY,
      );
      if (sent) {
        result.sent++;
        await db.orderWatch.deleteMany({ where: { orderId: o.id } });
        continue;
      }
      // aparelho que cancelou: sem inscrição, o pedido passa para a lista da loja na Agenda
      if (dead.length) await db.orderWatch.deleteMany({ where: { id: { in: dead } } });
      if (dead.length === o.watches.length) result.removed++;
      else result.failed++;
      await unmark();
    } catch (e) {
      console.error("[hora de voltar] aviso", e);
      result.failed++;
      await unmark().catch(() => {});
    }
  }
  result.pruned = await pruneWatches(now, storeIds);
  return result;
}

/** Inscrições de pedidos concluídos que não servem mais: já lembrados, fora do prazo ou de serviço que perdeu o "costuma voltar" */
async function pruneWatches(now: Date, storeIds?: string[]): Promise<number> {
  const kept = await db.order.findMany({
    // na última hora, o aviso de "concluído" ainda pode estar saindo
    where: { ...(storeIds ? { storeId: { in: storeIds } } : {}), status: "COMPLETED", completedAt: { lt: new Date(now.getTime() - 3_600_000) }, watches: { some: {} } },
    select: { id: true, completedAt: true, returnRemindedAt: true, lines: { select: lineSelect } },
  });
  const over = kept.filter((o) => {
    const r = returnAt(o);
    return !r || o.returnRemindedAt !== null || now.getTime() >= r.at + KEEP_MS;
  });
  if (!over.length) return 0;
  return (await db.orderWatch.deleteMany({ where: { orderId: { in: over.map((o) => o.id) } } })).count;
}
