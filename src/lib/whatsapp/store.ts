import "server-only";
import { db } from "@/lib/db";
import { openToken, sealToken } from "@/lib/oauth";
import { MERCHANT_PAUSE_MS, SEND_BLOCKED } from "./bot";
import { CONTACT_RETENTION_MS, SERVICE_WINDOW_MS } from "./config";
import { waIdsForPhone } from "./phone";

/* Ligação da loja com o WhatsApp e os contatos (só número, nome e horários). */

export class WhatsAppError extends Error {}

export type Connection = {
  storeId: string;
  wabaId: string;
  phoneNumberId: string;
  token: string;
  autoReply: boolean;
  statusUpdates: boolean;
  greeting: string;
  store: {
    name: string;
    slug: string;
    openingHours: string;
    state: string;
    status: string;
    deletedAt: Date | null;
    acceptingOrders: boolean;
    pausedUntil: Date | null;
    offersServices: boolean;
    sellsVehicles: boolean;
    category: { slug: string } | null;
  };
};

/**
 * Loja conectada dona deste número (o id vem em todo aviso da Meta); null = desconhecido ou desconectado.
 * Devolve também a loja já excluída: o aviso de cancelamento dos pedidos dela ainda sai por aqui.
 */
export async function connByPhoneNumberId(phoneNumberId: string): Promise<Connection | null> {
  const row = await db.storeWhatsApp.findUnique({
    where: { phoneNumberId },
    select: {
      storeId: true,
      wabaId: true,
      phoneNumberId: true,
      accessToken: true,
      status: true,
      autoReply: true,
      statusUpdates: true,
      greeting: true,
      store: {
        select: {
          name: true,
          slug: true,
          openingHours: true,
          state: true,
          status: true,
          deletedAt: true,
          acceptingOrders: true,
          pausedUntil: true,
          offersServices: true,
          sellsVehicles: true,
          category: { select: { slug: true } },
        },
      },
    },
  });
  if (!row || row.status !== "CONNECTED") return null;
  const token = openToken(row.accessToken);
  if (!token) return null;
  return { ...row, token };
}

/** Mesma coisa, pela loja (avisos de status do pedido) */
export async function connByStore(storeId: string): Promise<Connection | null> {
  const row = await db.storeWhatsApp.findUnique({ where: { storeId }, select: { phoneNumberId: true } });
  return row ? connByPhoneNumberId(row.phoneNumberId) : null;
}

/** A loja que hoje segura este número, se não for `storeId`. `free`: a ligação caiu ou a loja foi excluída, o número pode mudar */
export async function otherHolder(phoneNumberId: string, storeId: string): Promise<{ storeId: string; free: boolean } | null> {
  const row = await db.storeWhatsApp.findUnique({ where: { phoneNumberId }, select: { storeId: true, status: true, store: { select: { deletedAt: true } } } });
  if (!row || row.storeId === storeId) return null;
  return { storeId: row.storeId, free: row.status !== "CONNECTED" || row.store.deletedAt !== null };
}

export async function saveConnection(
  storeId: string,
  c: { wabaId: string; phoneNumberId: string; displayPhone: string; verifiedName: string; token: string },
) {
  const other = await otherHolder(c.phoneNumberId, storeId);
  if (other) {
    if (!other.free) throw new WhatsAppError("Este número de WhatsApp já está ligado a outra loja do Vitraa.");
    // a ligação antiga caiu (Meta desconectou) ou é de loja excluída: o número passa para esta loja
    await disconnectStore(other.storeId);
  }
  const data = {
    wabaId: c.wabaId,
    phoneNumberId: c.phoneNumberId,
    displayPhone: c.displayPhone.slice(0, 40),
    verifiedName: c.verifiedName.slice(0, 120),
    accessToken: sealToken(c.token),
    status: "CONNECTED",
    lastError: null,
    connectedAt: new Date(),
  };
  await db.storeWhatsApp.upsert({ where: { storeId }, create: { storeId, ...data }, update: data });
}

/** Lojista desconectou no painel: apaga o token e os contatos (o app dele continua igual) */
export async function disconnectStore(storeId: string) {
  await db.$transaction([db.whatsAppContact.deleteMany({ where: { storeId } }), db.storeWhatsApp.deleteMany({ where: { storeId } })]);
}

/** A Meta avisou que o número saiu (celular parado, lojista tirou o Vitraa…) */
export async function markDisconnected(wabaId: string, reason: string) {
  const rows = await db.storeWhatsApp.findMany({ where: { wabaId, status: "CONNECTED" }, select: { storeId: true } });
  if (!rows.length) return [];
  await db.storeWhatsApp.updateMany({ where: { wabaId }, data: { status: "DISCONNECTED", lastError: reason.slice(0, 80) } });
  return rows.map((r) => r.storeId);
}

/** O token foi recusado pela Meta: o painel pede para conectar de novo */
export async function markTokenError(storeId: string, reason: string) {
  await db.storeWhatsApp.updateMany({ where: { storeId }, data: { lastError: reason.slice(0, 80) } });
}

export type InboundContact = { id: string; lastBotReplyAt: Date | null; pausedUntil: Date | null };

/**
 * Cliente escreveu. Devolve o contato como estava antes desta mensagem (para o robô decidir) e
 * se este aviso já tinha sido tratado (a Meta entrega de novo quando não recebe resposta a tempo).
 */
export async function recordInbound(
  storeId: string,
  ev: { waId: string; name: string; messageId: string; at: Date },
): Promise<{ duplicate: boolean; contact: InboundContact }> {
  const name = ev.name.slice(0, 60);
  const prev = await db.whatsAppContact.findUnique({
    where: { storeId_waId: { storeId, waId: ev.waId } },
    select: { id: true, lastBotReplyAt: true, pausedUntil: true, lastInboundId: true, lastInboundAt: true },
  });
  if (!prev) {
    try {
      const created = await db.whatsAppContact.create({
        data: { storeId, waId: ev.waId, name, lastInboundAt: ev.at, lastInboundId: ev.messageId },
        select: { id: true, lastBotReplyAt: true, pausedUntil: true },
      });
      return { duplicate: false, contact: created };
    } catch {
      // dois avisos ao mesmo tempo: o outro criou; trata este como repetido
      const row = await db.whatsAppContact.findUniqueOrThrow({ where: { storeId_waId: { storeId, waId: ev.waId } }, select: { id: true, lastBotReplyAt: true, pausedUntil: true } });
      return { duplicate: true, contact: row };
    }
  }
  const contact = { id: prev.id, lastBotReplyAt: prev.lastBotReplyAt, pausedUntil: prev.pausedUntil };
  // mesma mensagem de novo, ou uma mais antiga que a última tratada (a Meta reenvia o que não
  // confirmamos a tempo): não age de novo e não volta o horário da última mensagem
  if (prev.lastInboundId === ev.messageId || ev.at < prev.lastInboundAt) return { duplicate: true, contact };
  const res = await db.whatsAppContact.updateMany({
    where: { id: prev.id, lastInboundId: prev.lastInboundId, lastInboundAt: { lte: ev.at } },
    data: { lastInboundAt: ev.at, lastInboundId: ev.messageId, ...(name ? { name } : {}) },
  });
  return { duplicate: res.count === 0, contact };
}

/**
 * Reserva a saudação antes de mandar: duas mensagens quase juntas chegam em execuções diferentes
 * e as duas veriam o cliente sem resposta. Só quem reservou manda.
 */
export async function claimGreeting(contact: InboundContact, at: Date): Promise<boolean> {
  const res = await db.whatsAppContact.updateMany({ where: { id: contact.id, lastBotReplyAt: contact.lastBotReplyAt }, data: { lastBotReplyAt: at } });
  return res.count === 1;
}
/** a saudação não saiu: devolve a vez, sem passar por cima de uma resposta mais nova */
export async function releaseGreeting(contact: InboundContact, at: Date) {
  await db.whatsAppContact.updateMany({ where: { id: contact.id, lastBotReplyAt: at }, data: { lastBotReplyAt: contact.lastBotReplyAt } });
}

export async function markBotReplied(contactId: string, at = new Date()) {
  await db.whatsAppContact.updateMany({ where: { id: contactId }, data: { lastBotReplyAt: at } });
}

/** a resposta não chegou: o cliente volta a contar como não respondido */
export async function clearBotReply(storeId: string, waId: string) {
  const ids = waIdsForPhone(waId);
  await db.whatsAppContact.updateMany({ where: { storeId, waId: { in: ids.length ? [...ids, ...withNinth(waId)] : [waId] } }, data: { lastBotReplyAt: null } });
}
/** 55 + DDD + 8 dígitos: a mesma linha com o nono dígito */
const withNinth = (waId: string) => (/^55\d{10}$/.test(waId) ? [`${waId.slice(0, 4)}9${waId.slice(4)}`] : []);

export async function markSendBlocked(storeId: string, code: number) {
  await db.storeWhatsApp.updateMany({ where: { storeId, status: "CONNECTED" }, data: { lastError: `${SEND_BLOCKED}:${code}` } });
}
export async function clearSendBlocked(phoneNumberId: string) {
  await db.storeWhatsApp.updateMany({ where: { phoneNumberId, lastError: { startsWith: SEND_BLOCKED } }, data: { lastError: null } });
}

/** horário "nunca escreveu": contato criado pelo lojista, fora da janela de 24 h (e a faxina leva) */
const NEVER = new Date(0);

/**
 * O lojista escreveu pelo celular: o robô sai daquela conversa por 2 h. Se o cliente ainda não
 * tinha escrito, cria o contato já pausado (sem contar como mensagem do cliente).
 */
export async function recordEcho(storeId: string, waId: string, at: Date) {
  const pausedUntil = new Date(at.getTime() + MERCHANT_PAUSE_MS);
  const res = await db.whatsAppContact.updateMany({
    where: { storeId, waId: { in: waIdsForPhone(waId).length ? waIdsForPhone(waId) : [waId] } },
    data: { pausedUntil },
  });
  if (res.count === 0) {
    await db.whatsAppContact
      .create({ data: { storeId, waId, lastInboundAt: NEVER, pausedUntil } })
      .catch(() => db.whatsAppContact.updateMany({ where: { storeId, waId }, data: { pausedUntil } }));
  }
}

/** wa_id do cliente deste telefone se ele escreveu para a loja nas últimas ~24 h (janela grátis) */
export async function contactInWindow(storeId: string, phone: string, now = new Date()): Promise<string | null> {
  return contactInWindowIds(storeId, waIdsForPhone(phone), now);
}

/** o primeiro destes wa_id (ou a forma com/sem o 9) que escreveu nas últimas ~24 h */
export async function contactInWindowIds(storeId: string, waIds: string[], now = new Date()): Promise<string | null> {
  const ids = [...new Set(waIds.flatMap((id) => (waIdsForPhone(id).length ? waIdsForPhone(id) : [id])))];
  if (!ids.length) return null;
  const c = await db.whatsAppContact.findFirst({
    where: { storeId, waId: { in: ids }, lastInboundAt: { gte: new Date(now.getTime() - SERVICE_WINDOW_MS) } },
    orderBy: { lastInboundAt: "desc" },
    select: { waId: true },
  });
  return c?.waId ?? null;
}

export async function pruneContacts(now = new Date()) {
  const res = await db.whatsAppContact.deleteMany({
    where: {
      lastInboundAt: { lt: new Date(now.getTime() - CONTACT_RETENTION_MS) },
      // o lojista está falando com ele agora: sem o contato, o robô entraria na conversa
      OR: [{ pausedUntil: null }, { pausedUntil: { lt: now } }],
    },
  });
  return res.count;
}

/** O que o painel mostra (sem o token) */
export async function storeWhatsAppView(storeId: string) {
  return db.storeWhatsApp.findUnique({
    where: { storeId },
    select: { displayPhone: true, verifiedName: true, status: true, lastError: true, autoReply: true, statusUpdates: true, greeting: true, connectedAt: true },
  });
}

export async function saveWhatsAppSettings(storeId: string, s: { autoReply: boolean; statusUpdates: boolean; greeting: string }) {
  await db.storeWhatsApp.updateMany({ where: { storeId }, data: s });
}
