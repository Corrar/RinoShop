import "server-only";
import { Prisma } from "@prisma/client";
import { isOverdue, type AdminHome, type HomePeriod, type MoveCounts, type MoveKey, type Movement, type SilentStore, type TopStore } from "@/lib/admin-home";
import { CONTACT_REFS, ORDER_WHATSAPP_REFS } from "@/lib/constants";
import { dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { resolvePeriod, sum, summarize } from "@/lib/finance";
import { date } from "@/lib/format";
import { storeClosedMessage } from "@/lib/orders";
import { getAdminBadges, getStoreDemand, txWindowWhere } from "@/lib/queries/admin";
import { servedCityBySlug } from "@/lib/served-cities";
import { STALLED_DAYS } from "@/lib/store-readiness";
import { storeZone } from "@/lib/store-zone";

const DAY = 86_400_000;
const daysBefore = (d: Date, n: number) => new Date(d.getTime() - n * DAY);

/** Loja de verdade: a de teste e a apagada ficam fora de tudo */
const REAL = { isTest: false, deletedAt: null } satisfies Prisma.StoreWhereInput;
const LIVE = { ...REAL, status: "ACTIVE" } satisfies Prisma.StoreWhereInput;
const REAL_SQL = Prisma.sql`s."isTest" = false AND s."deletedAt" IS NULL`;
/** CONTACT_REFS em SQL: sem o IS NULL, o NOT IN descartaria o clique sem refId */
const CONTACT_SQL = Prisma.sql`(e."refId" IS NULL OR e."refId" NOT IN (${Prisma.join([...ORDER_WHATSAPP_REFS])}))`;

/** Início do admin (/admin), só leitura. As regras estão no contrato, em src/lib/admin-home.ts. */
export async function getAdminHome(periodo: HomePeriod, agora: Date = new Date()): Promise<AdminHome> {
  const [todo, movement, stores, money] = await Promise.all([getTodo(agora), getMovement(agora), getStores(agora), getMoney(agora)]);
  return { period: periodo, todo: { ...todo, claims: money.claims }, movement, stores, money: money.month };
}

// ---------------------------------------------------------------------------
// Para resolver
// ---------------------------------------------------------------------------

async function getTodo(now: Date): Promise<Omit<AdminHome["todo"], "claims">> {
  const recent = { gte: daysBefore(now, STALLED_DAYS) };
  const [badges, silent, pending, promos, empty, stalled, demand] = await Promise.all([
    getAdminBadges(),
    getSilent(now),
    db.store.findMany({ where: { ...REAL, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 2, select: { id: true, name: true, createdAt: true } }),
    // por loja, e não por destaque: a mesma loja com dois aparece uma vez
    db.store.findMany({ where: { ...REAL, promotions: { some: { status: "PENDING_REVIEW" } } }, orderBy: { createdAt: "asc" }, take: 2, select: { name: true } }),
    // mesma regra de needsProducts (Ativação): garagem e "sob consulta" não cadastram produto
    db.store.findMany({ where: { ...LIVE, catalogOnRequest: false, sellsVehicles: false, products: { none: {} } }, orderBy: { createdAt: "desc" }, select: { name: true } }),
    // mesma conta de activationRows, sem trazer as lojas
    db.store.count({
      where: {
        ...LIVE,
        orders: { none: { status: { not: "CANCELLED" }, createdAt: recent } },
        quotes: { none: { createdAt: recent } },
        // para garagem e "sob consulta", contato também é sinal de vida
        OR: [
          { catalogOnRequest: false, sellsVehicles: false },
          { events: { none: { type: { in: ["WHATSAPP_CLICK", "PHONE_CLICK"] }, createdAt: recent, ...CONTACT_REFS } } },
        ],
      },
    }),
    getStoreDemand(30, now),
  ]);
  const wanted = demand.items[0];
  return {
    silent,
    approvals: {
      count: badges.pendingStores,
      names: pending.map((s) => s.name),
      firstId: pending[0]?.id ?? null,
      minutes: pending[0] ? minutesSince(pending[0].createdAt, now) : 0,
    },
    promos: { count: badges.pendingPromos, names: promos.map((s) => s.name) },
    couriers: badges.couriers,
    reports: badges.reports,
    photos: badges.photos,
    empty: { count: empty.length, names: empty.slice(0, 2).map((s) => s.name) },
    stalled: { count: stalled, days: STALLED_DAYS },
    wanted: wanted && wanted.people >= 2 ? { label: wanted.label, people: wanted.people, city: servedCityBySlug(wanted.citySlug)?.name ?? null } : null,
  };
}

const minutesSince = (at: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));

/** Lojas com pedido ou orçamento que já passou da hora de responder. Nada do cliente sai do banco. */
async function getSilent(now: Date): Promise<SilentStore[]> {
  // mais velho que uma semana já é caso perdido, e ficaria na lista para sempre
  const where = { status: "NEW", createdAt: { gte: daysBefore(now, 7), lte: now }, store: LIVE } as const;
  const store = { select: { id: true, name: true, whatsapp: true, openingHours: true, state: true } } as const;
  const [orders, quotes] = await Promise.all([
    db.order.findMany({ where: { ...where, channel: "APP" }, select: { createdAt: true, leadTimeDays: true, preferredSlot: true, store } }),
    db.quote.findMany({ where, select: { createdAt: true, store } }),
  ]);
  const byStore = new Map<string, SilentStore>();
  const add = (kind: "order" | "quote", s: (typeof orders)[number]["store"], minutes: number) => {
    const row = byStore.get(s.id) ?? { id: s.id, name: s.name, whatsapp: s.whatsapp, orders: 0, quotes: 0, minutes: 0 };
    row[kind === "order" ? "orders" : "quotes"]++;
    row.minutes = Math.max(row.minutes, minutes);
    byStore.set(s.id, row);
  };
  for (const o of orders) {
    const minutes = minutesSince(o.createdAt, now);
    const canWait = o.leadTimeDays != null || o.preferredSlot != null || storeClosedMessage(o.store.openingHours, o.createdAt, storeZone(o.store.state)) != null;
    if (isOverdue({ kind: "order", minutes, canWait })) add("order", o.store, minutes);
  }
  for (const q of quotes) {
    const minutes = minutesSince(q.createdAt, now);
    if (isOverdue({ kind: "quote", minutes, canWait: true })) add("quote", q.store, minutes);
  }
  return [...byStore.values()].sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, "pt-BR"));
}

// ---------------------------------------------------------------------------
// Movimento
// ---------------------------------------------------------------------------

async function getMovement(now: Date): Promise<Movement> {
  const midnight = dayStart(localDayKey(now));
  const since = daysBefore(midnight, 29);
  // o período anterior para na mesma hora de agora: hoje ainda não acabou
  const before = {
    7: { start: daysBefore(midnight, 6 + 7), end: daysBefore(now, 7) },
    30: { start: daysBefore(since, 30), end: daysBefore(now, 30) },
  };
  const [first, rows] = await Promise.all([
    db.storeEvent.findFirst({ where: { type: "VIEW" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    // uma passada só: os 30 dias, por dia, e os dois períodos anteriores somados
    db.$queryRaw<{ day: string; key: MoveKey; n: number; p7: number; p30: number }[]>`
      SELECT to_char(("at" - interval '3 hours')::date, 'YYYY-MM-DD') AS "day", "key",
             (COUNT(*) FILTER (WHERE "at" >= ${since}))::int AS "n",
             (COUNT(*) FILTER (WHERE "at" >= ${before[7].start} AND "at" <= ${before[7].end}))::int AS "p7",
             (COUNT(*) FILTER (WHERE "at" <= ${before[30].end}))::int AS "p30"
        FROM (
          SELECT e."createdAt" AS "at", CASE WHEN e."type" = 'VIEW' THEN 'visits' ELSE 'contacts' END AS "key"
            FROM "StoreEvent" e
            JOIN "Store" s ON s."id" = e."storeId"
           WHERE e."type" IN ('VIEW', 'WHATSAPP_CLICK', 'PHONE_CLICK')
             AND e."createdAt" >= ${before[30].start} AND e."createdAt" <= ${now}
             AND (e."type" = 'VIEW' OR ${CONTACT_SQL})
             AND ${REAL_SQL}
          UNION ALL
          SELECT o."createdAt", 'orders'
            FROM "Order" o
            JOIN "Store" s ON s."id" = o."storeId"
           WHERE o."createdAt" >= ${before[30].start} AND o."createdAt" <= ${now} AND o."status" <> 'CANCELLED' AND ${REAL_SQL}
        ) "moves"
       GROUP BY 1, 2`,
  ]);
  const days = Array.from({ length: 30 }, (_, i) => ({ day: localDayKey(daysBefore(now, 29 - i)), visits: 0, contacts: 0, orders: 0 }));
  const dayOf = new Map(days.map((d) => [d.day, d]));
  const total = { 7: { visits: 0, contacts: 0, orders: 0 }, 30: { visits: 0, contacts: 0, orders: 0 } } satisfies Record<7 | 30, MoveCounts>;
  for (const r of rows) {
    const day = dayOf.get(r.day);
    if (day) day[r.key] += r.n;
    total[7][r.key] += r.p7;
    total[30][r.key] += r.p30;
  }
  const covered = (start: Date) => first != null && first.createdAt <= start;
  return { days, previous: { 7: covered(before[7].start) ? total[7] : null, 30: covered(before[30].start) ? total[30] : null } };
}

// ---------------------------------------------------------------------------
// Lojas
// ---------------------------------------------------------------------------

async function getStores(now: Date): Promise<AdminHome["stores"]> {
  const since = daysBefore(dayStart(localDayKey(now)), 6);
  const range = { gte: since, lte: now };
  const [live, fresh, top] = await Promise.all([
    db.store.count({ where: LIVE }),
    db.store.count({ where: { ...LIVE, createdAt: range } }),
    db.$queryRaw<TopStore[]>`
      SELECT s."id", s."name", s."logoUrl", s."brandColor", v."visits",
             (SELECT COUNT(*) FROM "Order" o
               WHERE o."storeId" = s."id" AND o."status" <> 'CANCELLED' AND o."createdAt" >= ${since} AND o."createdAt" <= ${now})::int AS "orders"
        FROM (
          SELECT e."storeId", COUNT(*)::int AS "visits"
            FROM "StoreEvent" e
           WHERE e."type" = 'VIEW' AND e."createdAt" >= ${since} AND e."createdAt" <= ${now}
           GROUP BY e."storeId"
        ) v
        JOIN "Store" s ON s."id" = v."storeId"
       WHERE s."status" = 'ACTIVE' AND ${REAL_SQL}
       ORDER BY v."visits" DESC, "orders" DESC, s."name"
       LIMIT 3`,
  ]);
  return { live, fresh, top };
}

// ---------------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------------

/** Mesma conta do Financeiro (lá não há filtro de loja de teste): os números têm de bater */
async function getMoney(now: Date): Promise<{ month: AdminHome["money"]; claims: AdminHome["todo"]["claims"] }> {
  const window = resolvePeriod("mes", now).current;
  const [txs, expenses, pending] = await Promise.all([
    db.transaction.findMany({ where: txWindowWhere(window), select: { type: true, status: true, amount: true, fee: true, paidAt: true, createdAt: true } }),
    db.expense.findMany({ where: { date: { gte: window.start!, lt: window.end } }, select: { amount: true, category: true, date: true } }),
    db.transaction.findMany({ where: { status: "PENDING" }, select: { amount: true, claimedAt: true } }),
  ]);
  const s = summarize(txs, expenses, window);
  const claims = pending.filter((t) => t.claimedAt);
  return {
    month: { month: date(now, { month: "long" }), in: s.gross, out: s.fees + s.expenses, receivable: sum(pending.map((t) => t.amount)) },
    claims: { count: claims.length, amount: sum(claims.map((t) => t.amount)) },
  };
}
