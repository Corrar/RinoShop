import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { distanceKm, type Point } from "@/lib/distance";
import { ensureStoreGeo, geocodeDoor } from "@/lib/geo";
import { STAFF_GRACE_H, workingStaff } from "@/lib/store-team";
import type { BoardOffer, DeliveryAsk } from "./offer-text";
import { parseDealTerms } from "./terms";

/**
 * Pedido oferecido a quem entrega: aceitar ou "não posso". A loja nunca espera por isso: sem resposta, tudo segue, e
 * marcar que saiu vale como aceite. Recusar só solta aquele pedido; não há histórico, conta nem punição. Uma linha por
 * pedido, apagada quando ele termina (closeOffer). Pedido sem linha é de antes desta versão e não pergunta nada.
 */

export class OfferError extends Error {}
type Tx = Prisma.TransactionClient;
const NOT_YOURS = "Este pedido não está mais com você.";
const FORGOTTEN_DAYS = 30;

/** Valor por entrega do dia combinado que a pessoa está cumprindo nesta loja; null = diária, entregador fixo ou sem dia agora */
async function payOf(client: Pick<Tx, "courierDay">, staffId: string, at: Date): Promise<{ cents: number; from: boolean } | null> {
  const day = await client.courierDay.findFirst({
    // o acesso dura um pouco mais que o dia, sempre menos que STAFF_GRACE_H
    where: { staffId, cancelledAt: null, doorOkAt: { lte: at }, endsAt: { gt: new Date(at.getTime() - STAFF_GRACE_H * 3_600_000) } },
    orderBy: { doorOkAt: "desc" },
    select: { deal: { select: { terms: true } } },
  });
  if (!day) return null;
  try {
    const t = parseDealTerms(day.deal.terms);
    return t.perCents === null ? null : { cents: t.perCents, from: t.farCents !== null && t.farCents > t.perCents };
  } catch {
    // combinado ilegível: a loja escolhe assim mesmo, sem o valor na tela
    return null;
  }
}

/** Dentro de assignCourier, com o pedido travado. `before`: com quem ele estava. A mesma pessoa não é perguntada de novo */
export async function offerTo(tx: Tx, { orderId, staffId, before, status }: { orderId: string; staffId: string | null; before: string | null; status: string }, now = new Date()): Promise<void> {
  if (staffId === before && staffId) return;
  // a linha fica quando a loja tira a pessoa: guarda o ponto do endereço, que só é procurado uma vez
  if (!staffId) return void (await tx.deliveryOffer.updateMany({ where: { orderId }, data: { acceptedAt: null, refusedAt: null } }));
  const asked = { staffId, offeredAt: now, acceptedAt: status === "READY" ? now : null, refusedAt: null, cents: (await payOf(tx, staffId, now))?.cents ?? null };
  await tx.deliveryOffer.upsert({ where: { orderId }, create: { orderId, ...asked }, update: asked });
}

/** Trava o pedido e confere que ele está com esta pessoa agora */
async function lockMine(tx: Tx, userId: string, orderId: string, now: Date) {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  return tx.order.findFirst({
    where: { id: orderId, channel: "APP", mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] }, courier: { userId, role: "COURIER", ...workingStaff(now) } },
    select: { status: true, courierId: true },
  });
}

/** Aceitar. De novo não é erro */
export async function acceptDelivery(userId: string, orderId: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    const o = await lockMine(tx, userId, orderId, now);
    if (!o?.courierId) throw new OfferError(NOT_YOURS);
    const { count } = await tx.deliveryOffer.updateMany({ where: { orderId, staffId: o.courierId, acceptedAt: null }, data: { acceptedAt: now } });
    // o quadro da loja só busca a lista de novo quando updatedAt muda
    if (count) await tx.order.update({ where: { id: orderId }, data: { updatedAt: new Date() } });
  });
}

/** "Não posso": solta o pedido para a loja escolher outra pessoa. Só antes de sair. `first`: só o primeiro toque avisa a loja */
export async function refuseDelivery(userId: string, orderId: string, now = new Date()): Promise<{ first: boolean }> {
  return db.$transaction(async (tx) => {
    const o = await lockMine(tx, userId, orderId, now);
    if (!o?.courierId) {
      const row = await tx.deliveryOffer.findFirst({ where: { orderId, refusedAt: { not: null }, order: { courierId: null } }, select: { staffId: true } });
      if (row && (await tx.storeStaff.count({ where: { id: row.staffId, userId } }))) return { first: false };
      throw new OfferError(NOT_YOURS);
    }
    if (o.status !== "ACCEPTED") throw new OfferError("Você já saiu com este pedido. Fale com a loja.");
    await tx.order.update({ where: { id: orderId }, data: { courierId: null } });
    const said = { staffId: o.courierId, acceptedAt: null, refusedAt: now };
    await tx.deliveryOffer.upsert({ where: { orderId }, create: { orderId, ...said }, update: said });
    return { first: true };
  });
}

/** O pedido saiu para entrega: vale como aceite, seja quem for que marcou */
export const leftWithOrder = (tx: Tx, orderId: string) =>
  tx.deliveryOffer.updateMany({ where: { orderId, acceptedAt: null, refusedAt: null }, data: { acceptedAt: new Date() } });

/** Apaga a pergunta, dentro da transação que termina o pedido ou tira a pessoa da loja */
export const closeOffer = (tx: Tx, where: Prisma.DeliveryOfferWhereInput) => tx.deliveryOffer.deleteMany({ where });

/** Faxina: sobra de pedido encerrado, e a de pedido esquecido aberto (agendado pode esperar semanas) */
export const purgeOffers = async (now: Date) =>
  (await db.deliveryOffer.deleteMany({ where: { OR: [{ order: { status: { in: ["COMPLETED", "CANCELLED"] } } }, { offeredAt: { lt: new Date(now.getTime() - FORGOTTEN_DAYS * 86_400_000) } }] } })).count;

/* ------------------------------ o ponto do endereço ------------------------------ */

/**
 * Procura o endereço no mapa, depois da resposta à loja. Uma vez por pedido: a tentativa é marcada antes da consulta,
 * e falha não repete. Nunca lança, e nada do endereço vai para log.
 */
export async function locateOffer(orderId: string): Promise<void> {
  // no computador de quem desenvolve e nos testes não consulta o serviço de verdade, que é gratuito e de todos
  if (process.env.NODE_ENV !== "production" && process.env.GEOCODE_DOOR !== "1") return;
  try {
    if (!(await db.deliveryOffer.updateMany({ where: { orderId, geoAt: null }, data: { geoAt: new Date() } })).count) return;
    const o = await db.order.findUnique({
      where: { id: orderId },
      select: { address: true, store: { select: { id: true, address: true, neighborhood: true, city: true, state: true, latitude: true, longitude: true, geocodedAt: true } } },
    });
    if (!o) return;
    const p = await geocodeDoor(o.address, o.store, await ensureStoreGeo(o.store));
    // a fila não andou e nada foi consultado: a próxima escolha de entregador tenta de novo
    if (p === "busy") return void (await db.deliveryOffer.updateMany({ where: { orderId }, data: { geoAt: null } }));
    // o pedido pode ter terminado enquanto isso: a linha já não existe
    if (p) await db.deliveryOffer.updateMany({ where: { orderId }, data: p });
  } catch (e) {
    console.error("oferta: ponto do endereço", (e as { code?: string })?.code ?? (e instanceof Error ? e.name : "erro"));
  }
}

/* ------------------------------ o que cada tela recebe ------------------------------ */

export const offerSelect = { staffId: true, offeredAt: true, acceptedAt: true, refusedAt: true, cents: true, lat: true, lng: true } satisfies Prisma.DeliveryOfferSelect;
type Row = Prisma.DeliveryOfferGetPayload<{ select: typeof offerSelect }>;

const pointOf = (lat: number | null, lng: number | null): Point | null => (lat === null || lng === null ? null : { lat, lng });

/** Entregador: só o pedido que está com ele */
export async function deliveryAsk(status: string, staffId: string, offer: Row | null, at: { latitude: number | null; longitude: number | null }): Promise<DeliveryAsk | null> {
  if (!offer || offer.staffId !== staffId || offer.refusedAt) return null;
  const [store, door] = [pointOf(at.latitude, at.longitude), pointOf(offer.lat, offer.lng)];
  return {
    accepted: offer.acceptedAt !== null || status === "READY",
    cents: offer.cents,
    from: offer.cents !== null && Boolean((await payOf(db, staffId, offer.offeredAt))?.from),
    store,
    door,
    km: store && door && distanceKm(store, door),
  };
}

/** Quadro da loja. `nameOf`: nome de quem recusou. Antes do aceite da loja, a pessoa ainda não vê o pedido */
export function boardOffer(o: { status: string; courierId: string | null; offer: Row | null }, nameOf: (staffId: string) => string | undefined): BoardOffer | null {
  if (!o.offer || (o.status !== "ACCEPTED" && o.status !== "READY")) return null;
  if (!o.courierId) return o.offer.refusedAt ? { waiting: false, refusedBy: nameOf(o.offer.staffId) ?? "O entregador" } : null;
  if (o.offer.staffId !== o.courierId) return null;
  return { waiting: o.status === "ACCEPTED" && !o.offer.acceptedAt, refusedBy: null };
}
