import "server-only";
import { storeZone, type StoreZone } from "./store-zone";
import { createHash, randomBytes } from "node:crypto";
import type { OrderStatus, Prisma, StaffRole } from "@prisma/client";
import { getCurrentUser } from "./auth";
import { db } from "./db";
import { OrderError, advanceOrder, readOrderItems } from "./orders";
import { untilText } from "./staff-until";
import { activeStaff, workingStaff } from "./store-team";
import { nameWithAmount } from "./weigh-order";

/**
 * Equipe da loja. O painel (/painel) continua só do dono: quem é da equipe usa /equipe, com a
 * conta dele, e só alcança o que está aqui. Regra única para as ações: a permissão sai do pedido
 * (ou da loja) no banco, nunca do que o navegador mandou. Quem tem data para acabar (convite com data ou
 * motoboy contratado por dia) sai sozinho: toda consulta daqui usa activeStaff ou workingStaff.
 */
export const STAFF_MAX = 20;
const INVITE_DAYS = 7;

export class StaffError extends Error {}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const newInvite = () => {
  const token = randomBytes(24).toString("base64url");
  return { token, inviteHash: hash(token), inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) };
};

/* ------------------------------ dono: monta a equipe ------------------------------ */

export type StaffRow = {
  id: string;
  name: string;
  role: StaffRole;
  status: "ACTIVE" | "INVITED" | "EXPIRED";
  account: string | null;
  /** até quando tem acesso (ISO); null = equipe fixa */
  endsAt: string | null;
  /** contratado por dia pela rede de motoboys: não ocupa vaga da equipe */
  hired: boolean;
};

/** Contratado por dia: tem data para acabar e um dia combinado que aponta para esta linha */
const HIRED: Prisma.StoreStaffWhereInput = { endsAt: { not: null }, courierDays: { some: {} } };

export async function listStaff(storeId: string): Promise<StaffRow[]> {
  const rows = await db.storeStaff.findMany({
    where: { storeId, ...activeStaff() },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, role: true, userId: true, inviteExpiresAt: true, endsAt: true, user: { select: { name: true } }, courierDays: { select: { id: true }, take: 1 } },
  });
  const now = new Date();
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    status: r.userId ? "ACTIVE" : r.inviteExpiresAt && r.inviteExpiresAt > now ? "INVITED" : "EXPIRED",
    account: r.user?.name ?? null,
    endsAt: r.endsAt?.toISOString() ?? null,
    hired: r.endsAt !== null && r.courierDays.length > 0,
  }));
}

/** Cria a pessoa e o convite. O segredo só existe aqui: no banco fica o hash. `endsAt`: entregador só até essa hora */
export async function inviteStaff(storeId: string, name: string, role: StaffRole, endsAt: Date | null = null) {
  if (endsAt && role !== "COURIER") throw new StaffError("Só o convite de entregador pode ter data para acabar.");
  const { token, ...invite } = newInvite();
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    if ((await tx.storeStaff.count({ where: { storeId, ...activeStaff(), NOT: HIRED } })) >= STAFF_MAX)
      throw new StaffError(`A equipe já tem ${STAFF_MAX} pessoas. Tire alguém para convidar outra.`);
    const s = await tx.storeStaff.create({ data: { storeId, name, role, endsAt, ...invite }, select: { id: true } });
    return { id: s.id, token };
  });
}

/** Link novo para quem ainda não entrou (o anterior deixa de valer) */
export async function renewInvite(storeId: string, id: string) {
  const { token, ...invite } = newInvite();
  const { count } = await db.storeStaff.updateMany({ where: { id, storeId, userId: null, ...activeStaff() }, data: invite });
  if (!count) throw new StaffError("Esta pessoa já entrou ou não está mais na equipe.");
  return token;
}

/** Tira da equipe: perde o acesso na hora. As entregas em aberto ficam sem entregador. */
export async function removeStaff(storeId: string, id: string) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.storeStaff.updateMany({
      where: { id, storeId, removedAt: null },
      data: { removedAt: new Date(), userId: null, inviteHash: null, inviteExpiresAt: null },
    });
    if (!count) throw new StaffError("Esta pessoa não está mais na equipe.");
    await tx.order.updateMany({ where: { courierId: id, status: { in: ["NEW", "ACCEPTED", "READY"] } }, data: { courierId: null } });
  });
}

/* ------------------------------ convite ------------------------------ */

export async function findInvite(token: string) {
  if (!/^[\w-]{32}$/.test(token)) return null;
  return db.storeStaff.findFirst({
    where: { inviteHash: hash(token), userId: null, ...activeStaff(), inviteExpiresAt: { gt: new Date() }, store: { deletedAt: null } },
    select: { id: true, role: true, name: true, endsAt: true, store: { select: { id: true, slug: true, name: true, ownerId: true, state: true, logoUrl: true, brandColor: true } } },
  });
}

/**
 * Liga o convite à conta. Uma vez só: dois toques, ou duas pessoas com o link, não entram os dois. Quem já
 * trabalhou aqui com data para acabar volta na mesma linha, com o histórico das entregas dela.
 */
export async function acceptInvite(token: string, userId: string): Promise<string> {
  const inv = await findInvite(token);
  if (!inv) throw new StaffError("Este convite venceu ou já foi usado. Peça um link novo para a loja.");
  if (inv.store.ownerId === userId) throw new StaffError("Você é o dono desta loja. Mande o link para a pessoa da equipe.");
  const storeId = inv.store.id;
  await db.$transaction(async (tx) => {
    // a trava da loja faz dois convites aceitos juntos pela mesma conta passarem um de cada vez
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    const valid = { id: inv.id, inviteHash: hash(token), userId: null, ...activeStaff(), inviteExpiresAt: { gt: new Date() } };
    const used = "Este convite acabou de ser usado. Peça um link novo para a loja.";
    const joined = { joinedAt: new Date(), inviteHash: null, inviteExpiresAt: null };
    const before = await tx.storeStaff.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { id: true } });
    if (!before) {
      if (!(await tx.storeStaff.updateMany({ where: valid, data: { userId, ...joined } })).count) throw new StaffError(used);
      return;
    }
    // a linha dela também é travada: o acesso pela rede de motoboys pode estar sendo aberto agora
    await tx.$queryRaw`SELECT 1 FROM "StoreStaff" WHERE "id" = ${before.id} FOR UPDATE`;
    if (await tx.storeStaff.count({ where: { id: before.id, ...activeStaff() } })) throw new StaffError("Você já faz parte da equipe desta loja.");
    if (!(await tx.storeStaff.deleteMany({ where: valid })).count) throw new StaffError(used);
    await tx.storeStaff.update({
      where: { id: before.id },
      data: { ...joined, role: inv.role, name: inv.name, endsAt: inv.endsAt, removedAt: null },
    });
    // atendente não entrega: a que ficou aberta volta para a loja escolher quem leva
    if (inv.role !== "COURIER") await tx.order.updateMany({ where: { courierId: before.id, status: { in: OPEN } }, data: { courierId: null } });
  });
  return inv.store.slug;
}

/* ------------------------------ quem pode o quê ------------------------------ */

/** Lojas em que a conta é da equipe, ou em que ainda falta concluir uma entrega depois do fim */
export const membershipsOf = (userId: string) =>
  db.storeStaff.findMany({
    where: { userId, ...workingStaff(), store: { deletedAt: null } },
    orderBy: { joinedAt: "asc" },
    select: { id: true, role: true, name: true, store: { select: { id: true, slug: true, name: true, logoUrl: true, brandColor: true } } },
  });

/** A conta é da equipe desta loja (pelo endereço), com este papel? Depois do fim, só enquanto falta concluir uma entrega */
export async function memberOf(userId: string, slug: string, role?: StaffRole) {
  return db.storeStaff.findFirst({
    where: { userId, ...workingStaff(), ...(role ? { role } : {}), store: { slug, deletedAt: null } },
    select: { id: true, role: true, name: true, store: { include: { category: true } } },
  });
}

/** Dono ou atendente da loja: os dois cuidam dos pedidos */
export async function worksAtDesk(userId: string, storeId: string): Promise<boolean> {
  const n = await db.store.count({
    where: {
      id: storeId,
      deletedAt: null,
      OR: [{ ownerId: userId }, { staff: { some: { userId, role: "ATTENDANT", ...activeStaff() } } }],
    },
  });
  return n > 0;
}

/** Loja do pedido, se a conta logada cuida dos pedidos dela (dono ou atendente); null = não pode */
export async function deskOfOrder(orderId: unknown): Promise<{ storeId: string } | null> {
  if (typeof orderId !== "string" || !orderId || orderId.length > 40) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const o = await db.order.findUnique({ where: { id: orderId }, select: { storeId: true } });
  return o && (await worksAtDesk(user.id, o.storeId)) ? { storeId: o.storeId } : null;
}

/** O mesmo para o pedido de orçamento */
export async function deskOfQuote(quoteId: unknown): Promise<{ storeId: string } | null> {
  if (typeof quoteId !== "string" || !quoteId || quoteId.length > 40) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { storeId: true } });
  return q && (await worksAtDesk(user.id, q.storeId)) ? { storeId: q.storeId } : null;
}

/** E para a matrícula (ou aula experimental) */
export async function deskOfEnrollment(enrollmentId: unknown): Promise<{ storeId: string } | null> {
  if (typeof enrollmentId !== "string" || !enrollmentId || enrollmentId.length > 40) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId }, select: { storeId: true } });
  return e && (await worksAtDesk(user.id, e.storeId)) ? { storeId: e.storeId } : null;
}

/** E para uma aula do pacote */
export async function deskOfLesson(lessonId: unknown): Promise<{ storeId: string } | null> {
  if (typeof lessonId !== "string" || !lessonId || lessonId.length > 40) return null;
  const user = await getCurrentUser();
  if (!user) return null;
  const l = await db.courseLesson.findUnique({ where: { id: lessonId }, select: { storeId: true } });
  return l && (await worksAtDesk(user.id, l.storeId)) ? { storeId: l.storeId } : null;
}

/* ------------------------------ entregas ------------------------------ */

const OPEN: OrderStatus[] = ["NEW", "ACCEPTED", "READY"];

/** "Quem leva": só quem está com acesso agora. `until`: o motoboy contratado, até que horas é o combinado ("até 1h"). O acesso dura um pouco mais */
export async function listCouriers(storeId: string, now = new Date()): Promise<{ id: string; name: string; until?: string }[]> {
  const rows = await db.storeStaff.findMany({
    where: { storeId, role: "COURIER", userId: { not: null }, ...activeStaff(now) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, endsAt: true, store: { select: { state: true } }, courierDays: { orderBy: { endsAt: "desc" }, take: 1, select: { endsAt: true } } },
  });
  return rows.map(({ id, name, endsAt, store, courierDays }) => {
    if (!endsAt || !courierDays.length) return { id, name };
    const end = courierDays[0].endsAt;
    const text = untilText(end, now, storeZone(store.state));
    // acaba em menos de um dia: a hora basta
    return { id, name, until: `até ${end.getTime() - now.getTime() < 24 * 3_600_000 ? text.replace(/^(hoje|amanhã), /, "") : text}` };
  });
}

/**
 * Escolhe (ou tira) quem leva o pedido. Só entrega em aberto e só entregador da mesma loja. Devolve se o
 * pedido já foi aceito: antes disso, a entrega ainda não aparece para o entregador.
 */
export async function assignCourier(storeId: string, orderId: string, courierId: string | null): Promise<boolean> {
  await db.$transaction(async (tx) => {
    if (courierId) {
      // trava a pessoa e só depois confere: se o acesso dela está sendo cortado agora, este pedido espera e é recusado
      await tx.$queryRaw`SELECT 1 FROM "StoreStaff" WHERE "id" = ${courierId} FOR UPDATE`;
      if (!(await tx.storeStaff.count({ where: { id: courierId, storeId, role: "COURIER", userId: { not: null }, ...activeStaff() } })))
        throw new OrderError("Este entregador não está mais na equipe.");
    }
    const { count } = await tx.order.updateMany({
      where: { id: orderId, storeId, channel: "APP", mode: "DELIVERY", status: { in: OPEN } },
      data: { courierId },
    });
    if (!count) throw new OrderError("Este pedido já foi finalizado.");
  });
  return (await db.order.count({ where: { id: orderId, status: "NEW" } })) === 0;
}

export type Delivery = {
  id: string;
  number: number | null;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  address: string;
  reference: string;
  payment: string | null;
  changeFor: number | null;
  total: number;
  /** valor em aberto (item "a partir de", sob orçamento ou sem pesar, ou taxa de entrega a combinar): a loja combina o total */
  openPrice: boolean;
  paid: boolean;
  preferredSlot: string | null;
  slotMinutes: number | null;
  /** fuso da cidade da loja */
  tz: StoreZone;
  itemCount: number;
  items: { qty: number; name: string }[];
};
export type DoneDelivery = { id: string; number: number | null; neighborhood: string; completedAt: string; tz: StoreZone };

/**
 * O que o entregador vê: só os pedidos dele. Nome, telefone e endereço somem da tela quando a
 * entrega termina (fica o número, o bairro e a hora, para ele conferir quantas fez). Depois do fim do
 * acesso, só os abertos, por STAFF_GRACE_H; retirado da equipe, nada.
 */
export async function courierDeliveries(memberId: string, storeId: string): Promise<{ open: Delivery[]; done: DoneDelivery[] }> {
  const since = new Date(Date.now() - 24 * 3_600_000);
  const [open, done] = await Promise.all([
    db.order.findMany({
      where: { courierId: memberId, courier: workingStaff(), storeId, channel: "APP", mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] } },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: {
        id: true, number: true, status: true, customerName: true, customerPhone: true, address: true, reference: true, payment: true,
        changeFor: true, total: true, deliveryCharged: true, paidAt: true, preferredSlot: true, slotMinutes: true, itemCount: true, items: true, store: { select: { state: true } },
      },
    }),
    db.order.findMany({
      where: { courierId: memberId, courier: activeStaff(), storeId, status: "COMPLETED", completedAt: { gte: since } },
      orderBy: { completedAt: "desc" },
      take: 100,
      select: { id: true, number: true, neighborhood: true, completedAt: true, store: { select: { state: true } } },
    }),
  ]);
  return {
    open: open.map(({ paidAt, items, store, deliveryCharged, ...o }) => {
      const lines = readOrderItems(items);
      return { ...o, tz: storeZone(store.state), paid: paidAt !== null, openPrice: lines.some((l) => l.priceType) || deliveryCharged === null, items: lines.map((l) => ({ qty: l.qty, name: nameWithAmount(l) })) };
    }),
    done: done.map(({ store, ...o }) => ({ ...o, tz: storeZone(store.state), completedAt: o.completedAt!.toISOString() })),
  };
}

/** Entregador avança o próprio pedido: saiu para entrega → entregue. Nada além disso. */
export async function advanceDelivery(userId: string, orderId: string, from: OrderStatus): Promise<OrderStatus> {
  const o = await db.order.findFirst({
    where: { id: orderId, mode: "DELIVERY", status: { in: ["ACCEPTED", "READY"] }, courier: { userId, role: "COURIER", ...workingStaff() } },
    select: { storeId: true, courierId: true },
  });
  if (!o || (from !== "ACCEPTED" && from !== "READY")) throw new OrderError("Esta entrega não está mais com você.");
  return advanceOrder(o.storeId, orderId, from, null, o.courierId);
}
