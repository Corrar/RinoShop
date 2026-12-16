import "server-only";
import { db } from "./db";
import type { OrderStatus } from "./constants";
import { sealToken } from "./oauth";
import { readOrderItems } from "./orders";
import { slotDay } from "./preferred-slot";
import { siteUrl } from "./site";
import type { CalendarOrder } from "./calendar-feed";
import {
  CalendarAuthError,
  createVitraaCalendar,
  deleteEvent,
  freshAccessToken,
  revokeGoogleToken,
  upsertEvent,
} from "./google-calendar";

/**
 * Leva os atendimentos da loja para o Google Agenda conectado. Nada aqui pode
 * atrapalhar o pedido: falha do Google vira um aviso guardado na conexão, nunca um erro.
 */

const REVOKED = "revogado";
const panelUrl = () => `${siteUrl()}/painel/pedidos`;
const ON_CALENDAR: OrderStatus[] = ["ACCEPTED", "READY", "COMPLETED"];

const orderSelect = {
  id: true,
  storeId: true,
  status: true,
  number: true,
  preferredSlot: true,
  customerName: true,
  customerPhone: true,
  address: true,
  mode: true,
  items: true,
  updatedAt: true,
} as const;

type Row = {
  id: string;
  number: number | null;
  preferredSlot: string | null;
  customerName: string | null;
  customerPhone: string | null;
  address: string | null;
  mode: string | null;
  items: unknown;
  updatedAt: Date;
};
const toCalendarOrder = (o: Row): CalendarOrder => ({
  id: o.id,
  number: o.number,
  preferredSlot: o.preferredSlot,
  customerName: o.customerName ?? "",
  customerPhone: o.customerPhone ?? "",
  address: o.address ?? "",
  mode: o.mode,
  items: readOrderItems(o.items),
  updatedAt: o.updatedAt,
});

/** Mensagem curta do erro, sem dados de cliente nem tokens */
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 120);

/** O que o painel mostra: conta conectada e se precisa conectar de novo */
export async function googleCalendarStatus(storeId: string): Promise<{ email: string; needsReconnect: boolean } | null> {
  const row = await db.storeGoogleCalendar.findUnique({ where: { storeId }, select: { email: true, lastError: true } });
  return row ? { email: row.email, needsReconnect: row.lastError === REVOKED } : null;
}

export type SyncResult = "not-connected" | "saved" | "removed" | "skipped" | "revoked" | "failed";

/** Grava ou atualiza o evento; se o lojista apagou a agenda Vitraa, cria outra e tenta de novo */
async function saveEvent(storeId: string, storeName: string, calendarId: string, accessToken: string, o: CalendarOrder) {
  const r = await upsertEvent(accessToken, calendarId, o, panelUrl());
  if (r !== "calendar-gone") return;
  const fresh = await createVitraaCalendar(accessToken, storeName);
  await db.storeGoogleCalendar.update({ where: { storeId }, data: { calendarId: fresh } });
  await upsertEvent(accessToken, fresh, o, panelUrl());
}

/**
 * Espelha UM pedido na agenda do lojista: aceito com dia e período entra (ou é atualizado),
 * cancelado sai. Chamado depois de cada mudança de status; nunca lança.
 */
export async function syncOrderToGoogle(orderId: string): Promise<SyncResult> {
  try {
    const order = await db.order.findUnique({ where: { id: orderId }, select: orderSelect });
    if (!order) return "skipped";
    const conn = await db.storeGoogleCalendar.findUnique({
      where: { storeId: order.storeId },
      select: { calendarId: true, refreshToken: true, lastError: true, store: { select: { name: true } } },
    });
    if (!conn) return "not-connected";
    // acesso revogado: não insiste a cada pedido; o painel pede para conectar de novo
    if (conn.lastError === REVOKED) return "revoked";
    const cancelled = order.status === "CANCELLED";
    if (!order.preferredSlot || (!cancelled && !ON_CALENDAR.includes(order.status))) return "skipped";
    try {
      const token = await freshAccessToken(conn.refreshToken);
      if (cancelled) await deleteEvent(token, conn.calendarId, order.id);
      else await saveEvent(order.storeId, conn.store.name, conn.calendarId, token, toCalendarOrder(order));
      await db.storeGoogleCalendar.update({ where: { storeId: order.storeId }, data: { lastError: null, lastSyncAt: new Date() } });
      return cancelled ? "removed" : "saved";
    } catch (e) {
      const revoked = e instanceof CalendarAuthError;
      await db.storeGoogleCalendar.update({ where: { storeId: order.storeId }, data: { lastError: revoked ? REVOKED : reason(e) } }).catch(() => undefined);
      console.error(JSON.stringify({ event: "gcal_sync_failed", orderId, error: reason(e) }));
      return revoked ? "revoked" : "failed";
    }
  } catch (e) {
    console.error(JSON.stringify({ event: "gcal_sync_failed", orderId, error: reason(e) }));
    return "failed";
  }
}

/**
 * Conclui a conexão: cria a agenda "Vitraa · <loja>", guarda o refresh token cifrado e
 * manda os atendimentos já aceitos de hoje em diante.
 */
export async function connectStore(store: { id: string; name: string }, tokens: { email: string; accessToken: string; refreshToken: string }) {
  const previous = await db.storeGoogleCalendar.findUnique({ where: { storeId: store.id }, select: { refreshToken: true } });
  const calendarId = await createVitraaCalendar(tokens.accessToken, store.name);
  const data = { email: tokens.email.trim().toLowerCase(), calendarId, refreshToken: sealToken(tokens.refreshToken), lastError: null, lastSyncAt: new Date() };
  await db.storeGoogleCalendar.upsert({ where: { storeId: store.id }, create: { storeId: store.id, ...data }, update: data });
  // trocou de conta: o acesso antigo não fica pendurado no Google
  if (previous) await revokeGoogleToken(previous.refreshToken).catch(() => false);

  const orders = await db.order.findMany({
    where: { storeId: store.id, status: { in: ON_CALENDAR }, preferredSlot: { gte: slotDay(new Date()) } },
    orderBy: { preferredSlot: "asc" },
    take: 100,
    select: orderSelect,
  });
  for (const o of orders) {
    try {
      await upsertEvent(tokens.accessToken, calendarId, toCalendarOrder(o), panelUrl());
    } catch (e) {
      console.error(JSON.stringify({ event: "gcal_backfill_failed", orderId: o.id, error: reason(e) }));
      break;
    }
  }
}

/** Desconecta: tira o acesso do Vitraa no Google e apaga a conexão (a agenda fica na conta do lojista) */
export async function disconnectStore(storeId: string) {
  const row = await db.storeGoogleCalendar.findUnique({ where: { storeId }, select: { refreshToken: true } });
  if (!row) return;
  await revokeGoogleToken(row.refreshToken).catch(() => false);
  await db.storeGoogleCalendar.deleteMany({ where: { storeId } });
}
