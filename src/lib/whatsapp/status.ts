import "server-only";
import { db } from "@/lib/db";
import { statusText } from "./bot";
import { send, trackingUrl } from "./inbound";
import { connByStore, contactInWindowIds } from "./store";
import { waIdsForPhone } from "./phone";

/**
 * Status do pedido pelo WhatsApp da loja conectada, com o mesmo texto do push e o link de
 * acompanhamento. Só dentro da janela de 24 h desde a última mensagem do cliente (grátis);
 * fora dela não manda (mensagem paga, fica para quando houver modelos aprovados). Nunca lança.
 */
export async function sendOrderStatusWhatsApp(orderId: string, msg: { title: string; body: string }): Promise<boolean> {
  try {
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { id: true, storeId: true, number: true, idemKey: true, status: true, cancelledBy: true, customerPhone: true, whatsappTo: true, store: { select: { slug: true } } },
    });
    // o cliente não recebe aviso do próprio cancelamento
    if (!o || (o.status === "CANCELLED" && o.cancelledBy === "CUSTOMER")) return false;
    const conn = await connByStore(o.storeId);
    if (!conn?.statusUpdates) return false;
    const to = await contactInWindowIds(o.storeId, [...(o.whatsappTo ? [o.whatsappTo] : []), ...waIdsForPhone(o.customerPhone)]);
    if (!to) return false;
    return await send(conn, to, statusText({ ...msg, number: o.number, link: trackingUrl(o, o.store.slug) }));
  } catch (e) {
    console.error(JSON.stringify({ event: "wa_status_failed", orderId, error: e instanceof Error ? e.message.slice(0, 160) : "erro" }));
    return false;
  }
}
