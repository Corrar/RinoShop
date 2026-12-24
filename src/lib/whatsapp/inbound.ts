import "server-only";
import { db } from "@/lib/db";
import { NO_HOURS_LABEL, openState } from "@/lib/hours";
import { storeZone } from "@/lib/store-zone";
import { orderToken } from "@/lib/orders";
import { acceptingNow, resumeText } from "@/lib/order-pause";
import { isGarageOnly } from "@/lib/queries/vehicles";
import { siteUrl } from "@/lib/site";
import { storeKindOf } from "@/lib/verticals";
import { WhatsAppAuthError, sendHealth, sendText } from "./api";
import { botDecision, greetingText, orderAckText, orderRefFromText } from "./bot";
import { sameWaId } from "./phone";
import type { WebhookEvent } from "./webhook";
import {
  type Connection,
  claimGreeting,
  clearBotReply,
  clearSendBlocked,
  connByPhoneNumberId,
  markBotReplied,
  markDisconnected,
  markSendBlocked,
  markTokenError,
  recordEcho,
  recordInbound,
  releaseGreeting,
} from "./store";

/* O que o Vitraa faz com cada aviso da Meta (roda depois de responder 200). Nunca lança. */

/** pedido citado na mensagem só vale se for desta loja e recente (o cliente acabou de mandar) */
const ORDER_ACK_MAX_AGE_MS = 2 * 24 * 3_600_000;

export const trackingUrl = (o: { id: string; idemKey: string | null }, slug: string) =>
  o.idemKey ? `${siteUrl()}/pedido/${o.id}?t=${encodeURIComponent(orderToken(o.idemKey))}` : `${siteUrl()}/loja/${slug}`;

export async function processEvents(events: WebhookEvent[]) {
  for (const ev of events) {
    try {
      if (ev.kind === "inbound") await onInbound(ev);
      else if (ev.kind === "echo") await onEcho(ev);
      else if (ev.kind === "failed") await onFailed(ev);
      else if (ev.kind === "delivered") await clearSendBlocked(ev.phoneNumberId);
      else await onDisconnected(ev);
    } catch (e) {
      console.error(JSON.stringify({ event: "wa_event_failed", kind: ev.kind, error: e instanceof Error ? e.message.slice(0, 160) : "erro" }));
    }
  }
}

async function onInbound(ev: Extract<WebhookEvent, { kind: "inbound" }>) {
  const conn = await connByPhoneNumberId(ev.phoneNumberId);
  // loja excluída com a ligação ainda no banco: não responde nem guarda o contato do cliente
  if (!conn || conn.store.deletedAt) return;
  const { duplicate, contact } = await recordInbound(conn.storeId, ev);
  if (duplicate) return;

  const ref = orderRefFromText(ev.text);
  const order =
    ref != null
      ? await db.order.findFirst({
          where: { storeId: conn.storeId, number: ref, channel: "APP", createdAt: { gte: new Date(Date.now() - ORDER_ACK_MAX_AGE_MS) } },
          select: { id: true, number: true, idemKey: true, whatsappTo: true, customerPhone: true },
        })
      : null;
  // o número do pedido é fácil de adivinhar: só confirma (e entrega o link com o token) para quem
  // fez o pedido, e uma vez só (whatsappTo vazio = ainda não confirmado por aqui)
  const mine = order && !order.whatsappTo && sameWaId(ev.waId, order.customerPhone) ? order : null;
  const now = new Date();
  // liga o pedido a este WhatsApp (avisos de status vão para cá); quem ganhar a corrida confirma
  const claimed = mine ? (await db.order.updateMany({ where: { id: mine.id, whatsappTo: null }, data: { whatsappTo: ev.waId } })).count === 1 : false;
  const decision = botDecision({ contact, now, autoReply: conn.autoReply, orderRef: claimed && mine ? mine.number : null });
  if (!decision) return;

  if (decision === "order-ack" && mine) {
    const body = orderAckText({ number: mine.number ?? 0, storeName: conn.store.name, link: trackingUrl(mine, conn.store.slug), statusUpdates: conn.statusUpdates });
    if (await send(conn, ev.waId, body)) await markBotReplied(contact.id, now);
    return;
  }
  // suspensa ou ainda sem aprovação: a página não abre, então não manda o link
  if (conn.store.status !== "ACTIVE") return;
  const body = await greetingFor(conn, ev.name, now);
  if (!(await claimGreeting(contact, now))) return;
  if (!(await send(conn, ev.waId, body))) await releaseGreeting(contact, now);
}

async function greetingFor({ storeId, store, greeting }: Connection, customerName: string, now: Date) {
  const tz = storeZone(store.state);
  const state = openState(store.openingHours, now, tz);
  const unknown = state.label === NO_HOURS_LABEL;
  return greetingText({
    storeName: store.name,
    customerName,
    custom: greeting,
    open: unknown ? null : state.open,
    openLabel: unknown ? "" : state.label,
    link: `${siteUrl()}/loja/${store.slug}`,
    kind: storeKindOf({ categorySlug: store.category?.slug, offersServices: store.offersServices }),
    garage: await isGarageOnly({ id: storeId, sellsVehicles: store.sellsVehicles }),
    accepting: acceptingNow(store, now),
    resume: resumeText(store, now, tz),
  });
}

async function onEcho(ev: Extract<WebhookEvent, { kind: "echo" }>) {
  const conn = await connByPhoneNumberId(ev.phoneNumberId);
  if (conn && !conn.store.deletedAt) await recordEcho(conn.storeId, ev.waId, ev.at);
}

/** a conta inteira não pode enviar: 131031 conta bloqueada, 368 suspensa por um tempo */
const ACCOUNT_BLOCKED = new Set([131031, 368]);

async function onFailed(ev: Extract<WebhookEvent, { kind: "failed" }>) {
  const conn = await connByPhoneNumberId(ev.phoneNumberId);
  if (!conn) return;
  if (ev.waId) await clearBotReply(conn.storeId, ev.waId);
  const blocked = ev.code !== null && ACCOUNT_BLOCKED.has(ev.code);
  if (blocked && ev.code !== null) await markSendBlocked(conn.storeId, ev.code);
  // o motivo vem da Meta e fala da conta, não do cliente
  const health = blocked ? await sendHealth(conn.token, conn.phoneNumberId).catch((e) => (e instanceof Error ? e.message : "erro")) : undefined;
  console.error(JSON.stringify({ event: "wa_not_delivered", storeId: conn.storeId, code: ev.code, health }));
}

async function onDisconnected(ev: Extract<WebhookEvent, { kind: "disconnected" }>) {
  const storeIds = await markDisconnected(ev.wabaId, ev.reason);
  for (const storeId of storeIds) await warnOwner(storeId);
}

/** Manda pelo número da loja; token recusado marca a loja para reconectar e avisa o dono */
export async function send(conn: Connection, to: string, body: string) {
  try {
    const r = await sendText(conn, to, body);
    if (!r.ok) console.error(JSON.stringify({ event: "wa_send_refused", storeId: conn.storeId, code: r.code ?? null }));
    return r.ok;
  } catch (e) {
    if (e instanceof WhatsAppAuthError) {
      await markTokenError(conn.storeId, "Acesso recusado pela Meta");
      await warnOwner(conn.storeId);
    }
    return false;
  }
}

async function warnOwner(storeId: string) {
  const s = await db.store.findUnique({ where: { id: storeId }, select: { ownerId: true, deletedAt: true } });
  // loja excluída não tem mais painel para conectar de novo
  if (!s || s.deletedAt) return;
  // import na hora: push.ts usa este módulo (avisos de status), e o ciclo ficaria no carregamento
  const { sendPushToUser } = await import("@/lib/push");
  await sendPushToUser(s.ownerId, {
    title: "WhatsApp desconectado do Vitraa",
    body: "As respostas automáticas e os avisos de pedido pararam. Toque para conectar de novo.",
    url: "/painel/whatsapp",
    tag: "whatsapp-desconectado",
  }).catch(() => undefined);
}
