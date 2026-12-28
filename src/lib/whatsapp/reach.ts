import "server-only";
import { db } from "@/lib/db";
import { pickReach, type OrderReach } from "@/lib/order-reach";
import { mailedOrders, undeliveredOrders, type MailRow } from "@/lib/order-status-email";
import { SERVICE_WINDOW_MS } from "./config";
import { waIdsForPhone } from "./phone";
import { connByStore } from "./store";

type Row = MailRow & { customerPhone: string; whatsappTo: string | null };
type Options = {
  /** a mudança que acabou de ser gravada, e não o que ainda falta no pedido */
  current?: boolean;
  /** a loja corrigiu o valor de um pedido que já estava pronto */
  corrected?: boolean;
  now?: Date;
};

/**
 * Por onde o aviso chega ao cliente: aparelho inscrito na tela do pedido, conversa aberta no WhatsApp ligado da
 * loja ou o e-mail da conta (as mesmas regras de notifyOrderStatus). Pedido fora do mapa: não chega nada.
 * O número de consultas não cresce com a lista.
 */
export async function reachableOrders(storeId: string, rows: readonly Row[], { now = new Date(), ...options }: Options = {}): Promise<Map<string, Exclude<OrderReach, null>>> {
  if (!rows.length) return new Map();
  // todas as formas do número (com e sem o 9): a Meta grava uma delas
  const ids = (o: Row) => [...(o.whatsappTo ? [o.whatsappTo, ...waIdsForPhone(o.whatsappTo)] : []), ...waIdsForPhone(o.customerPhone)];
  const [watches, conn, lost] = await Promise.all([
    db.orderWatch.findMany({ where: { orderId: { in: rows.map((o) => o.id) } }, select: { orderId: true, createdAt: true } }),
    connByStore(storeId),
    options.current ? new Map<string, Date>() : undeliveredOrders(rows, now),
  ]);
  // o aviso do Pronto não chegou ao aparelho: só vale o que foi ligado depois dele
  const watched = new Set(watches.filter((w) => w.createdAt > (lost.get(w.orderId) ?? new Date(0))).map((w) => w.orderId));
  const rest = rows.filter((o) => !watched.has(o.id));
  const waIds = conn?.statusUpdates ? [...new Set(rest.flatMap(ids))] : [];
  const [talking, mailed] = await Promise.all([
    waIds.length ? db.whatsAppContact.findMany({ where: { storeId, waId: { in: waIds }, lastInboundAt: { gte: new Date(now.getTime() - SERVICE_WINDOW_MS) } }, select: { waId: true } }) : [],
    mailedOrders(rest, { ...options, now }),
  ]);
  const open = new Set(talking.map((c) => c.waId));
  return new Map(
    rows.flatMap((o) => {
      const by = pickReach({ device: watched.has(o.id), whatsapp: ids(o).some((id) => open.has(id)), email: mailed.has(o.id) });
      return by ? [[o.id, by] as const] : [];
    }),
  );
}

/** Por onde sai o aviso da mudança que acabou de ser gravada. Ler antes de avisar: concluir e cancelar encerram as inscrições. Nunca lança */
export async function reachNow(orderId: string, corrected = false): Promise<OrderReach> {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { id: true, storeId: true, status: true, userId: true, total: true, leadTimeDays: true, preferredSlot: true, cancelledBy: true, readyAt: true, customerPhone: true, whatsappTo: true },
    });
    return o ? ((await reachableOrders(o.storeId, [o], { current: true, corrected })).get(orderId) ?? null) : null;
  } catch (e) {
    // o pedido já mudou: não saber por onde o aviso vai não pode virar erro na tela da loja
    console.error("aviso ao cliente: por onde", e);
    return null;
  }
}
