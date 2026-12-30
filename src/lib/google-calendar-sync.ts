import "server-only";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import type { OrderStatus } from "./constants";
import { sealToken } from "./oauth";
import { readOrderItems } from "./orders";
import { slotDay } from "./preferred-slot";
import { siteUrl } from "./site";
import { storeZone, type StoreZone } from "./store-zone";
import type { CalendarOrder } from "./calendar-feed";
import {
  CalendarAuthError,
  calendarConnectEnabled,
  calendarExists,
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
/** uma marca de "revogado" é testada de novo depois deste tempo (marca errada se conserta sozinha) */
const REVOKED_RETRY_MS = 24 * 60 * 60 * 1000;
/** quantos atendimentos o envio em lote manda de uma vez */
const BACKFILL_MAX = 100;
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
  slotMinutes: true,
  professionalName: true,
  store: { select: { state: true, ...discreetSelect } },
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
  slotMinutes: number | null;
  professionalName: string | null;
  store: { state: string } & Parameters<typeof discreetStore>[0];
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
  slotMinutes: o.slotMinutes,
  professionalName: o.professionalName,
  tz: storeZone(o.store.state),
  discreet: discreetStore(o.store),
});

/** Mensagem curta do erro, sem dados de cliente nem tokens */
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 120);

/**
 * O que o painel mostra: conta conectada, se precisa conectar de novo (acesso revogado)
 * e se a última sincronização falhou por outro motivo (aviso, sem pedir reconexão).
 */
export async function googleCalendarStatus(storeId: string): Promise<{ email: string; needsReconnect: boolean; failing: boolean } | null> {
  const row = await db.storeGoogleCalendar.findUnique({ where: { storeId }, select: { email: true, lastError: true } });
  return row ? { email: row.email, needsReconnect: row.lastError === REVOKED, failing: Boolean(row.lastError) && row.lastError !== REVOKED } : null;
}

export type SyncResult = "disabled" | "not-connected" | "saved" | "removed" | "skipped" | "revoked" | "failed";

/** Grava ou atualiza o evento; se o lojista apagou a agenda Vitraa, cria outra e tenta de novo */
async function saveEvent(storeId: string, storeName: string, calendarId: string, accessToken: string, o: CalendarOrder, fresh = false): Promise<string> {
  const r = await upsertEvent(accessToken, calendarId, o, panelUrl(), { fresh });
  if (r !== "calendar-gone") return calendarId;
  const created = await createVitraaCalendar(accessToken, storeName, o.tz);
  await db.storeGoogleCalendar.update({ where: { storeId }, data: { calendarId: created } });
  await upsertEvent(accessToken, created, o, panelUrl(), { fresh: true });
  return created;
}

/**
 * Envia (ou reenvia) os atendimentos aceitos de hoje em diante e tira os cancelados (o
 * cancelamento pode ter caído numa falha ou com o acesso revogado; apagar o que já não existe
 * não dá erro). Usado logo depois de conectar, quando a sincronização volta a funcionar depois de uma
 * falha e quando a agenda foi recriada. Um pedido com problema não impede os outros; só a perda do acesso interrompe.
 */
async function sendUpcoming(storeId: string, storeName: string, tz: StoreZone, calendarId: string, accessToken: string, fresh: boolean) {
  const from = slotDay(new Date(), 0, tz);
  const [orders, cancelled] = await Promise.all([
    db.order.findMany({
      where: { storeId, status: { in: ON_CALENDAR }, preferredSlot: { gte: from } },
      orderBy: { preferredSlot: "asc" },
      take: BACKFILL_MAX,
      select: orderSelect,
    }),
    db.order.findMany({
      where: { storeId, status: "CANCELLED", preferredSlot: { gte: from } },
      orderBy: { updatedAt: "desc" },
      take: BACKFILL_MAX,
      select: { id: true },
    }),
  ]);
  let current = calendarId;
  for (const o of orders) {
    try {
      current = await saveEvent(storeId, storeName, current, accessToken, toCalendarOrder(o), fresh);
    } catch (e) {
      if (e instanceof CalendarAuthError) throw e;
      console.error(JSON.stringify({ event: "gcal_backfill_failed", orderId: o.id, error: reason(e) }));
    }
  }
  for (const o of cancelled) {
    try {
      await deleteEvent(accessToken, current, o.id);
    } catch (e) {
      if (e instanceof CalendarAuthError) throw e;
      console.error(JSON.stringify({ event: "gcal_backfill_failed", orderId: o.id, error: reason(e) }));
    }
  }
}

/** Depois de conectar: manda os atendimentos já aceitos (roda fora da volta do Google; nunca lança) */
export async function backfillStore(storeId: string): Promise<void> {
  try {
    if (!calendarConnectEnabled()) return;
    const conn = await db.storeGoogleCalendar.findUnique({
      where: { storeId },
      select: { calendarId: true, refreshToken: true, store: { select: { name: true, state: true } } },
    });
    if (!conn) return;
    await sendUpcoming(storeId, conn.store.name, storeZone(conn.store.state), conn.calendarId, await freshAccessToken(conn.refreshToken), true);
    await db.storeGoogleCalendar.update({ where: { storeId }, data: { lastError: null, lastSyncAt: new Date() } });
  } catch (e) {
    const revoked = e instanceof CalendarAuthError;
    await db.storeGoogleCalendar.updateMany({ where: { storeId }, data: { lastError: revoked ? REVOKED : reason(e) } }).catch(() => undefined);
    console.error(JSON.stringify({ event: "gcal_backfill_failed", storeId, error: reason(e) }));
  }
}

/**
 * Espelha UM pedido na agenda do lojista: aceito com dia e período entra (ou é atualizado),
 * cancelado sai. Chamado depois de cada mudança de status; nunca lança.
 */
export async function syncOrderToGoogle(orderId: string): Promise<SyncResult> {
  try {
    // recurso desligado no servidor: nenhum dado de cliente sai para o Google
    if (!calendarConnectEnabled()) return "disabled";
    const order = await db.order.findUnique({ where: { id: orderId }, select: orderSelect });
    if (!order) return "skipped";
    const conn = await db.storeGoogleCalendar.findUnique({
      where: { storeId: order.storeId },
      select: { calendarId: true, refreshToken: true, lastError: true, updatedAt: true, store: { select: { name: true, state: true } } },
    });
    if (!conn) return "not-connected";
    // acesso revogado: não insiste a cada pedido (o painel pede para conectar de novo),
    // mas testa de novo uma vez por dia
    if (conn.lastError === REVOKED && Date.now() - conn.updatedAt.getTime() < REVOKED_RETRY_MS) return "revoked";
    const cancelled = order.status === "CANCELLED";
    if (!order.preferredSlot || (!cancelled && !ON_CALENDAR.includes(order.status))) return "skipped";
    try {
      const token = await freshAccessToken(conn.refreshToken);
      let calendarId = conn.calendarId;
      if (cancelled) await deleteEvent(token, calendarId, order.id);
      else calendarId = await saveEvent(order.storeId, conn.store.name, calendarId, token, toCalendarOrder(order));
      // vinha de uma falha (o que foi aceito nesse meio-tempo não chegou), ou o lojista apagou a agenda e a nova
      // só tem este pedido: reenvia os atendimentos aceitos
      const recreated = calendarId !== conn.calendarId;
      if (conn.lastError || recreated) await sendUpcoming(order.storeId, conn.store.name, storeZone(conn.store.state), calendarId, token, recreated);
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
 * Cliente apagou a conta: tira da agenda do lojista os eventos dos pedidos dele (nome, telefone
 * e endereço iam no evento). Vale para qualquer status, inclusive os concluídos. Nunca lança.
 */
export async function removeOrdersFromGoogle(orderIds: string[]): Promise<void> {
  try {
    if (!orderIds.length || !calendarConnectEnabled()) return;
    const orders = await db.order.findMany({
      where: { id: { in: orderIds }, preferredSlot: { not: null } },
      select: { id: true, storeId: true },
    });
    const byStore = new Map<string, string[]>();
    for (const o of orders) byStore.set(o.storeId, [...(byStore.get(o.storeId) ?? []), o.id]);
    for (const [storeId, ids] of byStore) await scrubEvents(storeId, ids);
  } catch (e) {
    console.error(JSON.stringify({ event: "gcal_scrub_failed", error: reason(e) }));
  }
}

/** Apaga da agenda da loja os eventos destes pedidos (nunca lança) */
async function scrubEvents(storeId: string, ids: string[]) {
  try {
    const conn = await db.storeGoogleCalendar.findUnique({ where: { storeId }, select: { calendarId: true, refreshToken: true } });
    if (!conn) return;
    const token = await freshAccessToken(conn.refreshToken);
    for (const id of ids) await deleteEvent(token, conn.calendarId, id).catch((e) => console.error(JSON.stringify({ event: "gcal_scrub_failed", orderId: id, error: reason(e) })));
  } catch (e) {
    console.error(JSON.stringify({ event: "gcal_scrub_failed", storeId, error: reason(e) }));
  }
}

/**
 * A loja apagou o pedido: o evento dele sai da agenda (o pedido já não está no banco, por
 * isso recebe a loja e o id do que foi apagado). Nunca lança.
 */
export async function removeDeletedOrderFromGoogle(deleted: { id: string; storeId: string; preferredSlot: string | null }): Promise<void> {
  if (!deleted.preferredSlot || !calendarConnectEnabled()) return;
  await scrubEvents(deleted.storeId, [deleted.id]);
}

/**
 * Conclui a conexão: guarda o refresh token cifrado e a agenda "Vitraa · <loja>".
 * Mesma conta de antes: reaproveita a agenda que já existe (não cria uma segunda).
 * Os atendimentos já aceitos vão depois, com backfillStore, para a volta do Google ser rápida.
 */
export async function connectStore(store: { id: string; name: string; state: string }, tokens: { email: string; accessToken: string; refreshToken: string }) {
  const email = tokens.email.trim().toLowerCase();
  const previous = await db.storeGoogleCalendar.findUnique({ where: { storeId: store.id }, select: { email: true, calendarId: true, refreshToken: true } });
  const sameAccount = Boolean(previous && email && previous.email === email);
  const reuse = sameAccount && (await calendarExists(tokens.accessToken, previous!.calendarId).catch(() => false));
  const calendarId = reuse ? previous!.calendarId : await createVitraaCalendar(tokens.accessToken, store.name, storeZone(store.state));
  const data = { email, calendarId, refreshToken: sealToken(tokens.refreshToken), lastError: null, lastSyncAt: new Date() };
  await db.storeGoogleCalendar.upsert({ where: { storeId: store.id }, create: { storeId: store.id, ...data }, update: data });
  // trocou de conta: o acesso da conta antiga não fica pendurado no Google. Na MESMA conta não
  // se revoga nada: o Google revoga por conta, e isso mataria o acesso que acabou de ser dado.
  if (previous && !sameAccount) await revokeIfUnused(previous.email, previous.refreshToken, store.id);
}

/** Revoga o acesso no Google só se nenhuma outra loja usa a mesma conta (a revogação vale para a conta toda) */
async function revokeIfUnused(email: string, sealedRefreshToken: string, storeId: string) {
  const shared = email ? await db.storeGoogleCalendar.count({ where: { email, storeId: { not: storeId } } }) : 0;
  if (shared === 0) await revokeGoogleToken(sealedRefreshToken).catch(() => false);
}

/** Desconecta: apaga a conexão e tira o acesso do Vitraa no Google (a agenda fica na conta do lojista) */
export async function disconnectStore(storeId: string) {
  const row = await db.storeGoogleCalendar.findUnique({ where: { storeId }, select: { email: true, refreshToken: true } });
  if (!row) return;
  await db.storeGoogleCalendar.deleteMany({ where: { storeId } });
  await revokeIfUnused(row.email, row.refreshToken, storeId);
}
