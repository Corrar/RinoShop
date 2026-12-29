import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { workingStaff } from "./store-team";
import type { DeliveryTrack, OrderTrackView } from "./track-text";

/**
 * Acompanhamento da entrega: "Estou chegando" e a última posição de quem está com o pedido. A posição só existe
 * depois que a pessoa liga, para um pedido por vez, enquanto ele está a caminho. Não há trajeto, e nada daqui vai
 * para log. Quem conclui, cancela ou troca o entregador apaga a linha na mesma transação (closeTrack).
 */

/** posição mais velha que isso não aparece para ninguém */
export const SPOT_MAX_AGE_MS = 15 * 60_000;
/** uma posição a cada tanto: o que chegar antes é ignorado. O celular manda de 5 em 5 s; a folga é da rede */
export const SPOT_EVERY_MS = 4_000;
/** precisão pior que isso (metros) mostraria a pessoa no lugar errado */
export const SPOT_MAX_ACCURACY = 500;
const LEFTOVER_MS = 86_400_000;

export class TrackError extends Error {}
const NOT_YOURS = "Esta entrega não está mais com você.";
type Tx = Prisma.TransactionClient;

/** Entrega a caminho, com esta pessoa, agora */
const mineNow = (userId: string, orderId: string, now: Date) =>
  // voltando para a loja com o pedido, a posição não interessa mais ao cliente
  ({ id: orderId, channel: "APP", mode: "DELIVERY", status: "READY", courier: { userId, role: "COURIER", ...workingStaff(now) }, NOT: { fail: { answer: "RETURN" } } }) satisfies Prisma.OrderWhereInput;
const NO_SPOT = { lat: null, lng: null, accuracy: null, spotAt: null };

/** Trava os pedidos sempre na mesma ordem, e antes da linha do acompanhamento: é a ordem de quem conclui e cancela */
const lockOrders = (tx: Tx, ids: string[]) => tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ANY(${ids}) ORDER BY "id" FOR UPDATE`;
/** O quadro da loja só busca a lista de novo quando updatedAt muda */
const touch = (tx: Tx, ids: string[]) => tx.order.updateMany({ where: { id: { in: ids }, status: "READY" }, data: { updatedAt: new Date() } });

/** "Estou chegando". Devolve se é a primeira vez: só ela avisa o cliente */
export async function arriving(userId: string, orderId: string, now = new Date()): Promise<{ first: boolean }> {
  return db.$transaction(async (tx) => {
    await lockOrders(tx, [orderId]);
    const o = await tx.order.findFirst({ where: mineNow(userId, orderId, now), select: { courierId: true, track: true } });
    if (!o?.courierId) throw new TrackError(NOT_YOURS);
    const mine = o.track?.staffId === o.courierId;
    if (mine && o.track?.arrivingAt) return { first: false };
    await tx.orderTrack.upsert({
      where: { orderId },
      create: { orderId, staffId: o.courierId, arrivingAt: now },
      update: { arrivingAt: now, ...(mine ? {} : { staffId: o.courierId, ...NO_SPOT }) },
    });
    await touch(tx, [orderId]);
    return { first: true };
  });
}

/** Liga a posição deste pedido e desliga a dos outros da pessoa, em todas as lojas: um cliente não a vê na casa de outro */
export async function startShare(userId: string, orderId: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    // NO KEY: não barra quem está concluindo e registra a entrega (recordRide), que segura o pedido e esperaria a pessoa
    // a pessoa primeiro (a ordem de assignCourier): ligar em dois pedidos juntos passa um de cada vez
    const staff = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "StoreStaff" WHERE "userId" = ${userId} ORDER BY "id" FOR NO KEY UPDATE`;
    const others = (await sharing(tx, staff.map((s) => s.id))).filter((id) => id !== orderId);
    await lockOrders(tx, [orderId, ...others]);
    const o = await tx.order.findFirst({ where: mineNow(userId, orderId, now), select: { courierId: true, track: true } });
    if (!o?.courierId) throw new TrackError(NOT_YOURS);
    if (others.length) {
      await tx.orderTrack.updateMany({ where: { orderId: { in: others } }, data: NO_SPOT });
      await touch(tx, others);
    }
    const mine = o.track?.staffId === o.courierId;
    if (mine && o.track?.spotAt) return;
    // spotAt sem lat: ligado, à espera da primeira posição
    await tx.orderTrack.upsert({
      where: { orderId },
      create: { orderId, staffId: o.courierId, spotAt: now },
      update: { ...NO_SPOT, spotAt: now, ...(mine ? {} : { staffId: o.courierId, arrivingAt: null }) },
    });
  });
}

const sharing = async (tx: Tx, staffIds: string[], orderId?: string) =>
  (await tx.orderTrack.findMany({ where: { staffId: { in: staffIds }, spotAt: { not: null }, ...(orderId ? { orderId } : {}) }, select: { orderId: true } })).map((t) => t.orderId);

/** Desliga e apaga a posição, deste pedido ou de todos da pessoa. Já desligado não é erro */
export async function stopShare(userId: string, orderId?: string): Promise<void> {
  await db.$transaction(async (tx) => {
    // a mesma trava de startShare: sem ela, um que está sendo ligado agora escaparia
    const staff = (await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "StoreStaff" WHERE "userId" = ${userId} ORDER BY "id" FOR NO KEY UPDATE`).map((s) => s.id);
    const ids = await sharing(tx, staff, orderId);
    if (!ids.length) return;
    await lockOrders(tx, ids);
    await tx.orderTrack.updateMany({ where: { orderId: { in: ids }, staffId: { in: staff } }, data: NO_SPOT });
    await touch(tx, ids);
  });
}

export type SpotInput = { lat: number; lng: number; accuracy: number };
/** stopped = não está compartilhando (a tela para de mandar); ignored = cedo demais */
export type SpotResult = "saved" | "ignored" | "imprecise" | "invalid" | "stopped";

/** Guarda a posição no lugar da anterior */
export async function saveSpot(userId: string, orderId: string, { lat, lng, accuracy }: SpotInput, now = new Date(), /** quando o GPS leu */ readAt = now): Promise<SpotResult> {
  if (![lat, lng, accuracy].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || accuracy < 0) return "invalid";
  if (accuracy > SPOT_MAX_ACCURACY) return "imprecise";
  const o = await db.order.findFirst({ where: mineNow(userId, orderId, now), select: { courierId: true, track: { select: { staffId: true, lat: true, spotAt: true } } } });
  if (!o?.courierId || !o.track?.spotAt || o.track.staffId !== o.courierId) return "stopped";
  // as condições valem de novo na gravação: envio atrasado não traz a posição de volta depois de parar ou concluir
  const { count } = await db.orderTrack.updateMany({
    where: { orderId, staffId: o.courierId, spotAt: { not: null }, OR: [{ lat: null }, { spotAt: { lte: new Date(readAt.getTime() - SPOT_EVERY_MS) } }] },
    data: { lat, lng, accuracy: Math.round(accuracy), spotAt: readAt },
  });
  if (!count) return "ignored";
  // só a primeira (ou a que volta depois de vencida) faz o quadro da loja buscar a lista; as outras, a janela do pedido consulta
  if (o.track.lat === null || now.getTime() - o.track.spotAt.getTime() > SPOT_MAX_AGE_MS) await touch(db, [orderId]);
  return "saved";
}

/* ------------------------------ o que cada tela recebe ------------------------------ */

export const trackSelect = { staffId: true, arrivingAt: true, lat: true, lng: true, spotAt: true } satisfies Prisma.OrderTrackSelect;
type Row = Prisma.OrderTrackGetPayload<{ select: typeof trackSelect }>;
type Tracked = { status: string; mode: string | null; courierId: string | null; track: Row | null };

/** Cliente e loja. Quem chama já conferiu que a pessoa pode abrir o pedido */
export function orderTrackView(o: Tracked, now = new Date()): OrderTrackView | null {
  const t = o.track;
  if (!t || o.status !== "READY" || o.mode !== "DELIVERY" || t.staffId !== o.courierId) return null;
  const fresh = t.spotAt && now.getTime() - t.spotAt.getTime() <= SPOT_MAX_AGE_MS;
  const spot = fresh && t.lat !== null && t.lng !== null ? { lat: t.lat, lng: t.lng, at: t.spotAt!.toISOString() } : null;
  return t.arrivingAt || spot ? { arrivingAt: t.arrivingAt?.toISOString() ?? null, spot } : null;
}

/** Entregador: sem as coordenadas */
export const deliveryTrackSelect = { staffId: true, arrivingAt: true, spotAt: true } satisfies Prisma.OrderTrackSelect;
export function deliveryTrack(status: string, staffId: string, t: Prisma.OrderTrackGetPayload<{ select: typeof deliveryTrackSelect }> | null): DeliveryTrack | null {
  if (status !== "READY") return null;
  const mine = t?.staffId === staffId ? t : null;
  return { arriving: Boolean(mine?.arrivingAt), sharing: Boolean(mine?.spotAt) };
}

/** Só o acompanhamento de um pedido, para a janela aberta no quadro da loja */
export async function readTrack(storeId: string, orderId: string): Promise<OrderTrackView | null> {
  const o = await db.order.findFirst({ where: { id: orderId, storeId, channel: "APP" }, select: { status: true, mode: true, courierId: true, track: { select: trackSelect } } });
  return o && orderTrackView(o);
}

/* ------------------------------ fim ------------------------------ */

/** Apaga o acompanhamento, dentro da transação que termina a entrega ou tira o entregador (depois de mexer no pedido) */
export const closeTrack = (tx: Tx, where: Prisma.OrderTrackWhereInput) => tx.orderTrack.deleteMany({ where });

/** Faxina: o que sobrou de entrega que ninguém concluiu */
export async function purgeTracks(now: Date) {
  const old = { lt: new Date(now.getTime() - LEFTOVER_MS) };
  return (await db.orderTrack.deleteMany({ where: { OR: [{ spotAt: old }, { spotAt: null, createdAt: old }] } })).count;
}
