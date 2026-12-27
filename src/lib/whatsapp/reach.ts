import "server-only";
import { db } from "@/lib/db";
import { SERVICE_WINDOW_MS } from "./config";
import { waIdsForPhone } from "./phone";
import { connByStore } from "./store";

type Row = { id: string; customerPhone: string; whatsappTo: string | null };

/**
 * Pedidos em que um aviso chega ao cliente agora: aparelho inscrito na tela do pedido ou conversa aberta no
 * WhatsApp ligado da loja (as mesmas regras de notifyOrderStatus e sendOrderStatusWhatsApp).
 */
export async function reachableOrders(storeId: string, rows: readonly Row[], now = new Date()): Promise<Set<string>> {
  if (!rows.length) return new Set();
  // todas as formas do número (com e sem o 9): a Meta grava uma delas
  const ids = (o: Row) => [...(o.whatsappTo ? [o.whatsappTo, ...waIdsForPhone(o.whatsappTo)] : []), ...waIdsForPhone(o.customerPhone)];
  const [watched, conn] = await Promise.all([db.orderWatch.findMany({ where: { orderId: { in: rows.map((o) => o.id) } }, select: { orderId: true } }), connByStore(storeId)]);
  const found = new Set(watched.map((w) => w.orderId));
  const rest = conn?.statusUpdates ? rows.filter((o) => !found.has(o.id)) : [];
  if (!rest.length) return found;
  const talking = await db.whatsAppContact.findMany({
    where: { storeId, waId: { in: [...new Set(rest.flatMap(ids))] }, lastInboundAt: { gte: new Date(now.getTime() - SERVICE_WINDOW_MS) } },
    select: { waId: true },
  });
  const open = new Set(talking.map((c) => c.waId));
  for (const o of rest) if (ids(o).some((id) => open.has(id))) found.add(o.id);
  return found;
}
