import "server-only";
import type { Prisma } from "@prisma/client";
import { dayEnd, dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { readOrderItems } from "@/lib/orders";
import { activeStaff } from "@/lib/store-team";
import { STORE_ZONES, storeZone, zoneStoreWhere } from "@/lib/store-zone";
import { CASH_MAX_CENTS, type CashDropView, type DeskCash, type DropState, type HistoryRide, type RideCash, type RideHistory, type RiderCash } from "./cash-text";
import { periodRange } from "./earnings-text";

/**
 * Entregas feitas: o histórico de quem entregou e o dinheiro que o cliente pagou na porta. Quem entrega diz que levou o
 * dinheiro à loja, e a loja confere; ou a loja marca direto que recebeu. É registro dos dois, não pagamento: nada passa
 * pelo Vitraa, e nada aqui bloqueia pedido, loja ou pessoa.
 */
export class CashError extends Error {}
type Tx = Prisma.TransactionClient;
const CHANGED = "O valor mudou enquanto você olhava. Confira de novo.";
const GONE = "Este acerto não está mais aqui. A lista foi atualizada.";
/** acertos já certos ficam à vista por estes dias */
const SHOW_DAYS = 7;
const HISTORY_MAX = 1000;
const FIRST_MONTH = "2025-01";

/** Dentro da transação que conclui o pedido, antes de apagar a oferta */
export async function recordRide(tx: Tx, orderId: string, now = new Date()): Promise<void> {
  const o = await tx.order.findUnique({ where: { id: orderId }, select: { channel: true, mode: true, courierId: true, payment: true, total: true, paidAt: true, items: true, deliveryCharged: true, offer: { select: { staffId: true, cents: true } } } });
  if (!o?.courierId || o.channel !== "APP" || o.mode !== "DELIVERY") return;
  const cash = o.payment === "CASH" && !o.paidAt && o.total > 0;
  const ride = {
    staffId: o.courierId, doneAt: now, payCents: o.offer?.staffId === o.courierId ? o.offer.cents : null,
    cashCents: cash ? o.total : null, openPrice: cash && (o.deliveryCharged === null || readOrderItems(o.items).some((l) => l.priceType)),
  };
  await tx.courierRide.upsert({ where: { orderId }, create: { orderId, ...ride }, update: {} });
}

/** Uma pessoa por vez: dois acertos juntos não levam a mesma entrega */
const lockStaff = (tx: Tx, where: { id: string }) => tx.$queryRaw`SELECT 1 FROM "StoreStaff" WHERE "id" = ${where.id} FOR UPDATE`;
const inHand = (staffId: string) => ({ staffId, dropId: null, cashCents: { not: null } }) satisfies Prisma.CourierRideWhereInput;

/** Junta o que está na mão num acerto só. `expected`: o valor que a pessoa viu na tela */
async function drop(tx: Tx, staffId: string, expected: number, more: Partial<Prisma.CashDropUncheckedCreateInput>) {
  const rides = await tx.courierRide.findMany({ where: inHand(staffId), select: { orderId: true, cashCents: true } });
  const cents = rides.reduce((n, r) => n + (r.cashCents ?? 0), 0);
  if (!rides.length || cents !== expected) throw new CashError(CHANGED);
  const { id } = await tx.cashDrop.create({ data: { staffId, cents, rides: rides.length, ...more }, select: { id: true } });
  await tx.courierRide.updateMany({ where: { orderId: { in: rides.map((r) => r.orderId) }, dropId: null }, data: { dropId: id } });
  return id;
}

/** "Entreguei o dinheiro". Vale também depois do fim do trabalho: o dinheiro ainda pode estar com a pessoa */
export async function handCash(userId: string, staffId: string, expected: number, now = new Date()): Promise<{ id: string }> {
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await lockStaff(tx, { id: staffId });
      if (!(await tx.storeStaff.count({ where: { id: staffId, userId, role: "COURIER" } }))) throw new CashError("Você não entrega mais para esta loja.");
      return { id: await drop(tx, staffId, expected, { saidAt: now }) };
    }),
  );
}

/** Tocou sem querer: desfaz enquanto a loja não respondeu */
export async function undoCash(userId: string, dropId: string): Promise<void> {
  const { count } = await db.cashDrop.deleteMany({ where: { id: dropId, answeredAt: null, byStore: false, staff: { userId } } });
  if (!count) throw new CashError("A loja já respondeu. Fale com ela.");
}

/** A loja confere. `counted` null = está certo; um valor = contou outro. Depois de um DIFF ela pode marcar que acertaram */
export async function answerCash(storeId: string, dropId: string, by: string, counted: number | null, now = new Date()): Promise<{ changed: boolean }> {
  if (counted !== null && (!Number.isInteger(counted) || counted < 0 || counted > CASH_MAX_CENTS)) throw new CashError("Confira o valor contado.");
  const row = await db.cashDrop.findFirst({ where: { id: dropId, staff: { storeId } }, select: { cents: true, okAt: true, countedCents: true } });
  if (!row) throw new CashError(GONE);
  if (row.okAt) return { changed: false };
  // contou o mesmo valor: está certo
  const ok = counted === null || counted === row.cents;
  if (!ok && row.countedCents === counted) return { changed: false };
  const { count } = await db.cashDrop.updateMany({ where: { id: dropId, okAt: null }, data: { answeredAt: now, answeredById: by, ...(ok ? { okAt: now } : { countedCents: counted }) } });
  if (count) return { changed: true };
  if (await db.cashDrop.count({ where: { id: dropId } })) return { changed: false };
  throw new CashError(GONE);
}

/** "Recebi o dinheiro", direto pela loja */
export async function collectCash(storeId: string, staffId: string, by: string, expected: number, now = new Date()): Promise<{ id: string }> {
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await lockStaff(tx, { id: staffId });
      if (!(await tx.storeStaff.count({ where: { id: staffId, storeId, role: "COURIER" } }))) throw new CashError(GONE);
      return { id: await drop(tx, staffId, expected, { saidAt: now, byStore: true, okAt: now, answeredAt: now, answeredById: by }) };
    }),
  );
}

/* ------------------------------ o que cada tela recebe ------------------------------ */

const dropSelect = { id: true, cents: true, rides: true, saidAt: true, okAt: true, countedCents: true, byStore: true } satisfies Prisma.CashDropSelect;
type DropRow = Prisma.CashDropGetPayload<{ select: typeof dropSelect }>;
const stateOf = (d: Pick<DropRow, "okAt" | "countedCents">): DropState => (d.okAt ? "OK" : d.countedCents !== null ? "DIFF" : "SAID");
const dropView = (d: DropRow): CashDropView => ({ id: d.id, cents: d.cents, rides: d.rides, saidAt: d.saidAt.toISOString(), state: stateOf(d), countedCents: d.countedCents, byStore: d.byStore });

/** Pessoas com dinheiro na mão ou acerto à vista */
async function people(where: Prisma.StoreStaffWhereInput, now: Date) {
  const shown = { OR: [{ okAt: null }, { okAt: { gte: new Date(now.getTime() - SHOW_DAYS * 86_400_000) } }] } satisfies Prisma.CashDropWhereInput;
  const rows = await db.storeStaff.findMany({
    where: { ...where, role: "COURIER", OR: [{ rides: { some: { dropId: null, cashCents: { not: null } } } }, { cashDrops: { some: shown } }] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, store: { select: { name: true, state: true } },
      rides: { where: { dropId: null, cashCents: { not: null } }, select: { cashCents: true, openPrice: true } },
      cashDrops: { where: shown, orderBy: { saidAt: "desc" }, take: 30, select: dropSelect },
    },
  });
  return rows.map((r) => ({
    ...r,
    hand: { cents: r.rides.reduce((n, x) => n + (x.cashCents ?? 0), 0), rides: r.rides.length, openPrice: r.rides.filter((x) => x.openPrice).length },
    drops: r.cashDrops.map(dropView),
  }));
}

/** Só o total, para o Início e os Ganhos */
export async function cashInHand(userId: string): Promise<number> {
  const { _sum } = await db.courierRide.aggregate({ where: { dropId: null, cashCents: { not: null }, staff: { userId, role: "COURIER", store: { deletedAt: null } } }, _sum: { cashCents: true } });
  return _sum.cashCents ?? 0;
}

export async function riderCash(userId: string, now = new Date()): Promise<RiderCash[]> {
  return (await people({ userId, store: { deletedAt: null } }, now)).map((p) => ({ staffId: p.id, store: p.store.name, tz: storeZone(p.store.state), ...p.hand, drops: p.drops }));
}

/** Quadro da loja. Quem chama já conferiu que a pessoa é desta loja */
export async function deskCash(storeId: string, now = new Date()): Promise<DeskCash[]> {
  const list = await people({ storeId }, now);
  if (!list.length) return [];
  const active = new Set((await db.storeStaff.findMany({ where: { id: { in: list.map((p) => p.id) }, ...activeStaff(now) }, select: { id: true } })).map((s) => s.id));
  return list.map((p) => ({ staffId: p.id, name: p.name, active: active.has(p.id), ...p.hand, drops: p.drops }));
}

const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Entregas concluídas de um mês, de todas as lojas em que a conta ainda está ligada. Mês inválido ou futuro vira o atual */
export async function rideHistory(userId: string, month: unknown, now = new Date()): Promise<RideHistory> {
  const today = localDayKey(now, STORE_ZONES[0]).slice(0, 7);
  const m = isMonth(month) && month >= FIRST_MONTH && month <= today ? month : today;
  const range = periodRange("mes", `${m}-01`);
  const where = {
    channel: "APP", mode: "DELIVERY", status: "COMPLETED", courier: { userId, role: "COURIER" },
    OR: STORE_ZONES.map((z) => ({ store: zoneStoreWhere(z), completedAt: { gte: dayStart(range.from, z), lte: dayEnd(range.to, z) } })),
  } satisfies Prisma.OrderWhereInput;
  const [rows, counts] = await Promise.all([
    db.order.findMany({
      where, orderBy: [{ completedAt: "desc" }, { id: "desc" }], take: HISTORY_MAX,
      select: { id: true, number: true, neighborhood: true, completedAt: true, store: { select: { name: true, state: true } }, ride: { select: { payCents: true, cashCents: true, drop: { select: { okAt: true, countedCents: true } } } } },
    }),
    db.order.groupBy({ by: ["storeId"], where, _count: true }),
  ]);
  const names = new Map((await db.store.findMany({ where: { id: { in: counts.map((c) => c.storeId) } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]));
  const days = new Map<string, HistoryRide[]>();
  for (const { ride, store, ...o } of rows) {
    const tz = storeZone(store.state);
    const cash: RideCash | null = ride?.cashCents == null ? null : { cents: ride.cashCents, state: ride.drop ? stateOf(ride.drop) : "HAND" };
    const day = localDayKey(o.completedAt!, tz);
    const list = days.get(day) ?? [];
    list.push({ id: o.id, number: o.number, store: store.name, neighborhood: o.neighborhood, at: o.completedAt!.toISOString(), tz, payCents: ride?.payCents ?? null, cash });
    days.set(day, list);
  }
  const total = counts.reduce((n, c) => n + c._count, 0);
  return {
    month: m, label: range.label, prev: m > FIRST_MONTH ? range.prev.slice(0, 7) : null, next: m < today ? range.next.slice(0, 7) : null, total,
    stores: counts.map((c) => ({ store: names.get(c.storeId) ?? "Loja", rides: c._count })).sort((a, b) => b.rides - a.rides || a.store.localeCompare(b.store, "pt-BR")),
    days: [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, rides]) => ({ day, rides })),
    cut: total > rows.length,
  };
}
