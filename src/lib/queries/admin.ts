/**
 * Consultas do painel admin. Aqui só buscamos/agrupamos dados do banco; toda a
 * matemática de caixa fica nas funções puras de `@/lib/finance`.
 *
 * Obs.: este módulo não importa "server-only" de propósito, para que
 * `scripts/finance-check.ts` consiga rodá-lo com `npx tsx` e conferir os
 * totais do dashboard contra somas brutas do Prisma.
 */
import { Prisma, Role, StoreStatus } from "@prisma/client";
import { NOISE_SEARCH_SQL } from "@/lib/search-noise";
import { groupStoreDemand, type DemandRow } from "@/lib/store-request";
import { db } from "@/lib/db";
import { AD_TYPES, EXPENSE_CATEGORIES, ROLES, STORE_STATUS, TRANSACTION_TYPES } from "@/lib/constants";
import {
  type DateWindow,

  billingProjection,
  breakdown,
  compare,
  dre,
  inWindow,
  lastMonths,
  monthlySeries,
  mrr,
  payingSubscription,
  occupancy,
  resolvePeriod,
  revenueBySource,
  summarize,
  sum,
  txDate,
} from "@/lib/finance";
import { safeJson } from "@/lib/utils";
import { dayStart, localDayKey } from "@/lib/dates";

const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** where de Transaction pela data de competência (paidAt ?? createdAt) */
export function txWindowWhere(w: { start: Date | null; end: Date }): Prisma.TransactionWhereInput {
  const range: Prisma.DateTimeFilter = { lt: w.end, ...(w.start ? { gte: w.start } : {}) };
  return { OR: [{ paidAt: range }, { paidAt: null, createdAt: range }] };
}

export type PromoState = "PENDING_PAYMENT" | "PENDING_REVIEW" | "LIVE" | "SCHEDULED" | "EXPIRED" | "REJECTED" | "CANCELLED";

/**
 * Status efetivo de um destaque: ACTIVE com endsAt no passado conta como
 * encerrado (mesmo antes de `expireDuePromotions()` gravar EXPIRED), e ACTIVE
 * com início no futuro conta como agendado.
 */
export function promoState(p: { status: string; startsAt: Date; endsAt: Date }, now: Date = new Date()): PromoState {
  if (p.status === "ACTIVE") {
    if (p.endsAt.getTime() < now.getTime()) return "EXPIRED";
    if (p.startsAt.getTime() > now.getTime()) return "SCHEDULED";
    return "LIVE";
  }
  return p.status as PromoState;
}

export const PROMO_STATE_LABEL: Record<PromoState, string> = {
  PENDING_PAYMENT: "Aguardando pagamento",
  PENDING_REVIEW: "Em análise",
  LIVE: "No ar",
  SCHEDULED: "Agendado",
  EXPIRED: "Encerrado",
  REJECTED: "Recusado",
  CANCELLED: "Cancelado",
};

/** Grava EXPIRED em todo destaque ACTIVE cujo fim já passou. Retorna quantos mudaram. */
export async function expireDuePromotions(now: Date = new Date()) {
  const r = await db.promotion.updateMany({ where: { status: "ACTIVE", endsAt: { lt: now } }, data: { status: "EXPIRED" } });
  return r.count;
}

/** where de destaques no ar agora */
export const liveWhere = (now: Date = new Date()): Prisma.PromotionWhereInput => ({
  status: "ACTIVE",
  startsAt: { lte: now },
  endsAt: { gte: now },
});

export async function getAdminSettings() {
  return db.settings.upsert({ where: { id: "global" }, update: {}, create: { id: "global" } });
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export async function getAdminBadges() {
  const [pendingStores, pendingPromos, recentErrors, reports, photos] = await Promise.all([
    db.store.count({ where: { status: "PENDING" } }),
    db.promotion.count({ where: { status: "PENDING_REVIEW" } }),
    db.errorLog.count({ where: { lastAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    db.report.count({ where: { status: "OPEN" } }),
    // fotos de avaliação para conferir ficam na mesma tela
    db.review.count({ where: { photoStatus: "PENDING", hiddenAt: null } }),
  ]);
  return { pendingStores, pendingPromos, recentErrors, openReports: reports + photos };
}

// ---------------------------------------------------------------------------
// Caixa / visão geral
// ---------------------------------------------------------------------------

export async function getOverview(periodKey?: string | null, now: Date = new Date()) {
  const period = resolvePeriod(periodKey, now);
  const months = lastMonths(12, now);
  // menor data necessária: início do período anterior ou da série de 12 meses
  const starts = [months[0].start, period.current.start, period.previous?.start].filter(Boolean) as Date[];
  const minStart = period.current.start == null ? null : new Date(Math.min(...starts.map((d) => d.getTime())));
  const fetchWindow: DateWindow = { start: minStart, end: period.current.end };

  const [txs, expenses, subs, pending, storeStatus, usersByRole, newUsers, newStores, liveByProduct, adProducts, pendingStores, pendingPromos] =
    await Promise.all([
      db.transaction.findMany({
        where: txWindowWhere(fetchWindow),
        select: {
          type: true,
          status: true,
          amount: true,
          fee: true,
          paidAt: true,
          createdAt: true,
          storeId: true,
          promotion: { select: { adProduct: { select: { type: true } } } },
        },
      }),
      db.expense.findMany({
        where: { date: { lt: fetchWindow.end, ...(minStart ? { gte: minStart } : {}) } },
        select: { amount: true, category: true, date: true },
      }),
      db.subscription.findMany({
        select: { status: true, currentPeriodEnd: true, plan: { select: { priceMonthly: true } }, store: { select: { status: true, deletedAt: true } } },
      }),
      db.transaction.aggregate({ where: { status: "PENDING" }, _sum: { amount: true }, _count: true }),
      db.store.groupBy({ by: ["status"], _count: true }),
      db.user.groupBy({ by: ["role"], _count: true }),
      db.user.count({ where: { createdAt: { lt: period.current.end, ...(period.current.start ? { gte: period.current.start } : {}) } } }),
      db.store.count({ where: { createdAt: { lt: period.current.end, ...(period.current.start ? { gte: period.current.start } : {}) } } }),
      db.promotion.groupBy({ by: ["adProductId"], where: { ...liveWhere(now), store: { deletedAt: null } }, _count: true }),
      db.adProduct.findMany({ orderBy: { pricePerDay: "desc" } }),
      db.store.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "asc" },
        take: 4,
        select: { id: true, name: true, createdAt: true, category: { select: { name: true } } },
      }),
      db.promotion.findMany({
        where: { status: "PENDING_REVIEW" },
        orderBy: { createdAt: "asc" },
        take: 4,
        select: { id: true, title: true, amount: true, createdAt: true, store: { select: { name: true } } },
      }),
    ]);

  const cur = summarize(txs, expenses, period.current);
  const prev = period.previous ? summarize(txs, expenses, period.previous) : null;

  // receita por origem e por tipo de destaque (período atual)
  const paidCur = txs.filter((t) => t.status === "PAID" && inWindow(txDate(t), period.current));
  const bySource = revenueBySource(txs, period.current, TRANSACTION_TYPES);
  const byAdType = breakdown(
    paidCur.filter((t) => t.type === "AD"),
    (t) => t.promotion?.adProduct.type ?? "OUTRO",
    (t) => t.amount,
    AD_TYPES,
  );

  // top 5 lojas que mais investiram no período
  const byStore = breakdown(
    paidCur.filter((t) => t.storeId),
    (t) => t.storeId!,
    (t) => t.amount,
  ).slice(0, 5);
  const storeRows = await db.store.findMany({
    where: { id: { in: byStore.map((s) => s.key) } },
    select: { id: true, name: true, slug: true, logoUrl: true, brandColor: true, category: { select: { name: true } } },
  });
  const topStores = byStore.map((b) => ({ ...b, store: storeRows.find((s) => s.id === b.key) ?? null }));

  const liveMap = new Map(liveByProduct.map((l) => [l.adProductId, l._count]));
  const slots = adProducts.map((p) => {
    const used = liveMap.get(p.id) ?? 0;
    return { id: p.id, type: p.type, name: p.name, used, max: p.maxActive, occupancy: occupancy(used, p.maxActive), active: p.active };
  });

  const statusCount = Object.fromEntries(STORE_STATUS.map((s) => [s, 0])) as Record<string, number>;
  for (const s of storeStatus) statusCount[s.status] = s._count;
  const roleCount = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<string, number>;
  for (const r of usersByRole) roleCount[r.role] = r._count;

  const paidSubs = subs.filter((s) => payingSubscription(s, now)).length;

  return {
    period,
    summary: cur,
    previous: prev,
    kpis: {
      gross: compare(cur.gross, prev?.gross),
      fees: compare(cur.fees, prev?.fees),
      expenses: compare(cur.expenses, prev?.expenses),
      profit: compare(cur.profit, prev?.profit),
      avgAdTicket: compare(cur.avgAdTicket ?? 0, prev ? (prev.avgAdTicket ?? 0) : null),
      /** variação da margem em pontos percentuais */
      marginDeltaPp: cur.margin != null && prev?.margin != null ? (cur.margin - prev.margin) * 100 : null,
    },
    mrr: mrr(subs, now),
    paidSubs,
    receivable: { amount: pending._sum.amount ?? 0, count: pending._count },
    bySource,
    byAdType,
    topStores,
    series: monthlySeries(txs, expenses, 12, now),
    health: {
      stores: statusCount,
      users: roleCount,
      newUsers,
      newStores,
      live: sum(slots.map((s) => s.used)),
      slots,
    },
    pendingStores,
    pendingPromos,
    pendingStoreCount: statusCount.PENDING ?? 0,
    pendingPromoCount: await db.promotion.count({ where: { status: "PENDING_REVIEW" } }),
  };
}

export type Overview = Awaited<ReturnType<typeof getOverview>>;

// ---------------------------------------------------------------------------
// Financeiro — receitas
// ---------------------------------------------------------------------------

export type TxFilters = {
  periodo?: string;
  de?: string;
  ate?: string;
  tipo?: string;
  status?: string;
  metodo?: string;
  loja?: string;
};

/** Converte filtros de URL na janela de datas (datas "de/até" vencem o atalho de período). */
export function filterWindow(f: TxFilters, now: Date = new Date()): DateWindow {
  if (f.de || f.ate) {
    // dias no fuso de Rinópolis (o servidor roda em UTC)
    const start = f.de ? dayStart(f.de) : null;
    const end = f.ate ? new Date(dayStart(f.ate).getTime() + DAY) : new Date(now.getTime() + 1);
    return {
      start: start && !Number.isNaN(start.getTime()) ? start : null,
      end: Number.isNaN(end.getTime()) ? new Date(now.getTime() + 1) : end,
    };
  }
  return resolvePeriod(f.periodo ?? "90d", now).current;
}

export function txWhere(f: TxFilters, now: Date = new Date()): Prisma.TransactionWhereInput {
  const and: Prisma.TransactionWhereInput[] = [txWindowWhere(filterWindow(f, now))];
  if (f.tipo) and.push({ type: f.tipo });
  if (f.status) and.push({ status: f.status });
  if (f.metodo) and.push({ method: f.metodo });
  if (f.loja?.trim()) {
    const q = f.loja.trim();
    and.push({ OR: [{ store: { name: { contains: q, mode: "insensitive" } } }, { description: { contains: q, mode: "insensitive" } }] });
  }
  return { AND: and };
}

export const TX_PAGE_SIZE = 40;

export async function listTransactions(f: TxFilters, page = 1) {
  const where = txWhere(f);
  const [rows, count, byStatus] = await Promise.all([
    db.transaction.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * TX_PAGE_SIZE,
      take: TX_PAGE_SIZE,
      include: { store: { select: { id: true, name: true, slug: true } }, promotion: { select: { id: true, title: true } } },
    }),
    db.transaction.count({ where }),
    db.transaction.groupBy({ by: ["status"], where, _sum: { amount: true, fee: true }, _count: true }),
  ]);
  const paid = byStatus.find((s) => s.status === "PAID");
  const totals = {
    count,
    amount: sum(byStatus.map((s) => s._sum.amount ?? 0)),
    paid: paid?._sum.amount ?? 0,
    fees: paid?._sum.fee ?? 0,
    net: (paid?._sum.amount ?? 0) - (paid?._sum.fee ?? 0),
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, { amount: s._sum.amount ?? 0, count: s._count }])) as Record<
      string,
      { amount: number; count: number }
    >,
  };
  return { rows, totals, pages: Math.max(1, Math.ceil(count / TX_PAGE_SIZE)) };
}

/** Todas as transações do filtro (para o CSV) */
export function exportTransactions(f: TxFilters) {
  return db.transaction.findMany({
    where: txWhere(f),
    orderBy: { createdAt: "desc" },
    include: { store: { select: { name: true } } },
  });
}

// ---------------------------------------------------------------------------
// Financeiro — despesas e DRE
// ---------------------------------------------------------------------------

export async function listExpenses(f: { periodo?: string; categoria?: string }) {
  const w = resolvePeriod(f.periodo ?? "12m").current;
  const where: Prisma.ExpenseWhereInput = {
    date: { lt: w.end, ...(w.start ? { gte: w.start } : {}) },
    ...(f.categoria ? { category: f.categoria } : {}),
  };
  const [rows, byCat] = await Promise.all([
    db.expense.findMany({ where, orderBy: { date: "desc" } }),
    db.expense.groupBy({
      by: ["category"],
      where: { date: where.date },
      _sum: { amount: true },
      _count: true,
    }),
  ]);
  const byCategory = breakdown(
    byCat.flatMap((c) => [{ category: c.category, amount: c._sum.amount ?? 0 }]),
    (c) => c.category,
    (c) => c.amount,
    EXPENSE_CATEGORIES,
  );
  return { rows, total: sum(rows.map((r) => r.amount)), byCategory };
}

export async function getDre(now: Date = new Date()) {
  const start = lastMonths(12, now)[0].start;
  const end = lastMonths(1, now)[0].end;
  const [txs, expenses] = await Promise.all([
    db.transaction.findMany({
      where: txWindowWhere({ start, end }),
      select: { type: true, status: true, amount: true, fee: true, paidAt: true, createdAt: true },
    }),
    db.expense.findMany({ where: { date: { gte: start, lt: end } }, select: { amount: true, category: true, date: true } }),
  ]);
  return dre(txs, expenses, EXPENSE_CATEGORIES, 12, now);
}

// ---------------------------------------------------------------------------
// Lojas
// ---------------------------------------------------------------------------

export type StoreFilters = { q?: string; status?: string; categoria?: string; verificada?: string; plano?: string };

export async function listStores(f: StoreFilters) {
  // loja excluída (exclusão lógica) não aparece na lista
  const and: Prisma.StoreWhereInput[] = [{ deletedAt: null }];
  if (f.q?.trim()) {
    const q = f.q.trim();
    and.push({ OR: [{ name: { contains: q, mode: "insensitive" } }, { owner: { email: { contains: q, mode: "insensitive" } } }, { owner: { name: { contains: q, mode: "insensitive" } } }] });
  }
  // valor fora da lista (link editado à mão) é ignorado: enum inválido derrubaria a consulta
  if (f.status && Object.hasOwn(StoreStatus, f.status)) and.push({ status: f.status as StoreStatus });
  if (f.categoria) and.push({ OR: [{ categoryId: f.categoria }, { extraCategoryId: f.categoria }] });
  if (f.verificada === "1") and.push({ verified: true });
  if (f.verificada === "0") and.push({ verified: false });
  if (f.plano === "none") and.push({ subscription: { is: null } });
  else if (f.plano) and.push({ subscription: { planId: f.plano } });

  const since = new Date(Date.now() - 30 * DAY);
  const [stores, statusCounts] = await Promise.all([
    db.store.findMany({
      where: { AND: and },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        category: { select: { name: true, icon: true, color: true } },
        extraCategory: { select: { name: true } },
        owner: { select: { name: true, email: true } },
        subscription: { include: { plan: { select: { name: true, priceMonthly: true } } } },
      },
    }),
    db.store.groupBy({ by: ["status"], where: { deletedAt: null }, _count: true }),
  ]);
  const ids = stores.map((s) => s.id);
  const [revenue, views] = await Promise.all([
    db.transaction.groupBy({ by: ["storeId"], where: { storeId: { in: ids }, status: "PAID" }, _sum: { amount: true } }),
    db.storeEvent.groupBy({ by: ["storeId"], where: { storeId: { in: ids }, type: "VIEW", createdAt: { gte: since } }, _count: true }),
  ]);
  const revMap = new Map(revenue.map((r) => [r.storeId, r._sum.amount ?? 0]));
  const viewMap = new Map(views.map((v) => [v.storeId, v._count]));
  return {
    stores: stores.map((s) => ({ ...s, revenue: revMap.get(s.id) ?? 0, views30: viewMap.get(s.id) ?? 0 })),
    statusCounts: Object.fromEntries(statusCounts.map((s) => [s.status, s._count])) as Record<string, number>,
  };
}

export async function getStoreDetail(id: string, now: Date = new Date()) {
  const store = await db.store.findUnique({
    where: { id },
    include: {
      category: true,
      owner: { select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true, termsAcceptedAt: true, termsVersion: true } },
      subscription: { include: { plan: true } },
      promotions: { orderBy: { createdAt: "desc" }, include: { adProduct: { select: { name: true, type: true } } } },
      transactions: { orderBy: { createdAt: "desc" }, take: 12 },
      _count: { select: { products: true, vehicles: true, coupons: { where: { userId: null } }, reviews: true, favorites: true } },
    },
  });
  if (!store) return null;
  const since = new Date(now.getTime() - 30 * DAY);
  const [events, revenue] = await Promise.all([
    db.storeEvent.groupBy({ by: ["type"], where: { storeId: id, createdAt: { gte: since } }, _count: true }),
    db.transaction.groupBy({ by: ["status"], where: { storeId: id }, _sum: { amount: true }, _count: true }),
  ]);
  const ev = Object.fromEntries(events.map((e) => [e.type, e._count])) as Record<string, number>;
  const contacts = (ev.WHATSAPP_CLICK ?? 0) + (ev.PHONE_CLICK ?? 0) + (ev.MAP_CLICK ?? 0) + (ev.INSTAGRAM_CLICK ?? 0);
  const rev = Object.fromEntries(revenue.map((r) => [r.status, { amount: r._sum.amount ?? 0, count: r._count }])) as Record<
    string,
    { amount: number; count: number }
  >;
  return {
    store,
    metrics: {
      views: ev.VIEW ?? 0,
      contacts,
      whatsapp: ev.WHATSAPP_CLICK ?? 0,
      coupons: ev.COUPON_COPY ?? 0,
      favorites: ev.FAVORITE ?? 0,
    },
    revenue: { paid: rev.PAID?.amount ?? 0, paidCount: rev.PAID?.count ?? 0, refunded: rev.REFUNDED?.amount ?? 0, pending: rev.PENDING?.amount ?? 0 },
  };
}

// ---------------------------------------------------------------------------
// Destaques
// ---------------------------------------------------------------------------

export async function getPromotionsBoard(now: Date = new Date()) {
  const [promos, adProducts, live] = await Promise.all([
    db.promotion.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        store: { select: { id: true, name: true, slug: true, brandColor: true, logoUrl: true } },
        adProduct: { select: { name: true, type: true, maxActive: true } },
        transactions: { select: { id: true, status: true, amount: true } },
      },
    }),
    db.adProduct.findMany({ orderBy: { pricePerDay: "desc" }, include: { _count: { select: { promotions: true } } } }),
    db.promotion.groupBy({ by: ["adProductId"], where: { ...liveWhere(now), store: { deletedAt: null } }, _count: true }),
  ]);
  const withState = promos.map((p) => ({ ...p, state: promoState(p, now) }));
  const liveMap = new Map(live.map((l) => [l.adProductId, l._count]));
  const revenueByProduct = await db.transaction.findMany({
    where: { type: "AD", status: "PAID" },
    select: { amount: true, promotion: { select: { adProductId: true } } },
  });
  const revMap = new Map<string, number>();
  for (const t of revenueByProduct) {
    const k = t.promotion?.adProductId;
    if (k) revMap.set(k, (revMap.get(k) ?? 0) + t.amount);
  }
  return {
    pending: withState.filter((p) => p.state === "PENDING_REVIEW").reverse(),
    live: withState.filter((p) => p.state === "LIVE").sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime()),
    scheduled: withState.filter((p) => p.state === "SCHEDULED").sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
    history: withState.filter((p) => ["EXPIRED", "REJECTED", "CANCELLED", "PENDING_PAYMENT"].includes(p.state)),
    /** ACTIVE vencidos ainda não gravados como EXPIRED */
    staleCount: promos.filter((p) => p.status === "ACTIVE" && p.endsAt.getTime() < now.getTime()).length,
    adProducts: adProducts.map((a) => ({ ...a, live: liveMap.get(a.id) ?? 0, revenue: revMap.get(a.id) ?? 0 })),
  };
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------

export async function getPlansBoard(now: Date = new Date()) {
  const [settings, plans, subs, activeStores, noSub] = await Promise.all([
    getAdminSettings(),
    db.plan.findMany({ orderBy: [{ sortOrder: "asc" }, { priceMonthly: "asc" }] }),
    db.subscription.findMany({ select: { planId: true, status: true, currentPeriodEnd: true, store: { select: { status: true, deletedAt: true } } } }),
    db.store.count({ where: { status: "ACTIVE", isTest: false } }),
    db.store.count({ where: { status: "ACTIVE", isTest: false, subscription: { is: null } } }),
  ]);
  const planStats = plans.map((p) => {
    const mine = subs.filter((s) => s.planId === p.id);
    const byStatus: Record<string, number> = {};
    for (const s of mine) byStatus[s.status] = (byStatus[s.status] ?? 0) + 1;
    return {
      ...p,
      features: safeJson<string[]>(p.features, []),
      subscribers: mine.length,
      byStatus,
      mrr: mrr(
        mine.map((s) => ({ ...s, plan: { priceMonthly: p.priceMonthly } })),
        now,
      ),
    };
  });
  // lojas ATIVAS que sumiriam do app se a cobrança fosse ligada agora (ver lib/billing.ts)
  const wouldHide = subs.filter(
    (s) =>
      s.store.status === "ACTIVE" &&
      (["PAST_DUE", "CANCELLED"].includes(s.status) ||
        (s.status === "TRIAL" && (!s.currentPeriodEnd || s.currentPeriodEnd.getTime() < now.getTime()))),
  ).length;
  const freeActive = subs.filter((s) => s.store.status === "ACTIVE" && (s.status === "FREE" || s.status === "TRIAL")).length + noSub;
  return {
    settings,
    plans: planStats,
    totalMrr: sum(planStats.map((p) => p.mrr)),
    activeStores,
    wouldHide,
    freeActive,
  };
}

export { billingProjection };

// ---------------------------------------------------------------------------
// Categorias, usuários, buscas
// ---------------------------------------------------------------------------

export async function listCategories() {
  return db.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { stores: true } } },
  });
}

export async function listUsers(f: { q?: string; papel?: string; status?: string }) {
  const and: Prisma.UserWhereInput[] = [];
  if (f.q?.trim()) and.push({ OR: [{ name: { contains: f.q.trim(), mode: "insensitive" } }, { email: { contains: f.q.trim(), mode: "insensitive" } }] });
  if (f.papel && Object.hasOwn(Role, f.papel)) and.push({ role: f.papel as Role });
  if (f.status === "ativo") and.push({ active: true });
  if (f.status === "inativo") and.push({ active: false });
  const [users, roles] = await Promise.all([
    db.user.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        active: true,
        createdAt: true,
        _count: { select: { stores: true, reviews: true, favorites: true } },
      },
    }),
    db.user.groupBy({ by: ["role"], _count: true }),
  ]);
  return { users, roles: Object.fromEntries(roles.map((r) => [r.role, r._count])) as Record<string, number> };
}

export async function getSearchInsights(days = 30, now: Date = new Date()) {
  const since = new Date(now.getTime() - days * DAY);
  // tudo agregado no banco: a tabela de buscas cresce sem limite, não dá para trazer linha a linha
  type Row = { term: string; display: string; count: bigint; zero: bigint; avgResults: number | null; lastAt: Date };
  const topTerms = db.$queryRawUnsafe<Row[]>(
    `SELECT "normalized" AS term,
            (array_agg("query" ORDER BY "createdAt" DESC))[1] AS display,
            COUNT(*) AS count,
            COUNT(*) FILTER (WHERE "resultsCount" = 0) AS zero,
            AVG("resultsCount")::float AS "avgResults",
            MAX("createdAt") AS "lastAt"
       FROM "SearchLog"
      WHERE "createdAt" >= $1 AND "normalized" <> '' AND NOT ${NOISE_SEARCH_SQL}
      GROUP BY "normalized"
      ORDER BY COUNT(*) DESC
      LIMIT 15`,
    since,
  );
  const [top, totals, daily] = await Promise.all([
    topTerms,
    db.$queryRaw<{ total: bigint; zero: bigint; uniq: bigint }[]>`
      SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "resultsCount" = 0) AS zero, COUNT(DISTINCT "normalized") AS uniq
        FROM "SearchLog" WHERE "createdAt" >= ${since} AND NOT ${Prisma.raw(NOISE_SEARCH_SQL)}`,
    db.$queryRaw<{ day: string; total: bigint; zero: bigint }[]>`
      SELECT to_char(("createdAt" - interval '3 hours')::date, 'YYYY-MM-DD') AS day,
             COUNT(*) AS total, COUNT(*) FILTER (WHERE "resultsCount" = 0) AS zero
        FROM "SearchLog" WHERE "createdAt" >= ${since} AND NOT ${Prisma.raw(NOISE_SEARCH_SQL)}
       GROUP BY 1`,
  ]);
  const toTerm = (r: Row) => ({
    term: r.term,
    display: r.display,
    count: Number(r.count),
    zero: Number(r.zero),
    avgResults: r.avgResults ?? 0,
    lastAt: r.lastAt,
  });

  const perDay = new Map<string, { total: number; zero: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * DAY);
    perDay.set(localDayKey(d), { total: 0, zero: 0 });
  }
  for (const d of daily) {
    const cur = perDay.get(d.day);
    if (cur) {
      cur.total = Number(d.total);
      cur.zero = Number(d.zero);
    }
  }
  const t = totals[0];
  const total = Number(t?.total ?? 0);
  const zeroCount = Number(t?.zero ?? 0);
  return {
    total,
    unique: Number(t?.uniq ?? 0),
    zeroCount,
    zeroRate: total ? zeroCount / total : 0,
    top: top.map(toTerm),
    daily: [...perDay.entries()].map(([day, v]) => ({ day, label: `${day.slice(8, 10)}/${day.slice(5, 7)}`, ...v })),
  };
}

/** Teto de termos (por cidade) lidos para montar "Lojas que a cidade pede" */
const DEMAND_MAX_TERMS = 1000;
/** Termos que um visitante só consegue pôr na conta: robô com termo inventado não toma a lista */
const DEMAND_TERMS_PER_PERSON = 100;

/**
 * "Lojas que a cidade pede" (/admin/buscas): por termo e cidade, quantas pessoas distintas
 * pediram a loja ou buscaram sem achar nada no período. O banco já entrega uma linha por
 * pessoa, termo e cidade; as variações ("pizza", "pizzaria") são juntadas em lib/store-request.
 * Se passar do teto, ficam os de mais gente (no empate, os pedidos pelo botão).
 */
export async function getStoreDemand(days = 30, now: Date = new Date()) {
  const since = new Date(now.getTime() - days * DAY);
  // sem o código do visitante, cada linha conta como uma pessoa
  const rows = await db.$queryRaw<(DemandRow & { pos: number })[]>`
    WITH "wanted" AS (
      SELECT "normalized" AS "term", "query" AS "label", "citySlug", COALESCE("visitor", "id") AS "person", false AS "asked", "createdAt" AS "at"
        FROM "SearchLog"
       WHERE "createdAt" >= ${since} AND "resultsCount" = 0 AND "normalized" <> '' AND NOT ${Prisma.raw(NOISE_SEARCH_SQL)}
      UNION ALL
      SELECT "term", "label", "citySlug", COALESCE("visitor", "id"), true, "createdAt"
        FROM "StoreRequest"
       WHERE "createdAt" >= ${since}
    ), "people" AS (
      SELECT "term", "citySlug", "person", bool_or("asked") AS "asked", MAX("at") AS "lastAt",
             (array_agg("label" ORDER BY "at" DESC))[1] AS "label",
             ROW_NUMBER() OVER (PARTITION BY "person" ORDER BY bool_or("asked") DESC, MAX("at") DESC) AS "nth"
        FROM "wanted"
       GROUP BY "term", "citySlug", "person"
    ), "top" AS (
      SELECT "term", "citySlug", (ROW_NUMBER() OVER (ORDER BY COUNT(*) DESC, bool_or("asked") DESC, MAX("lastAt") DESC))::int AS "pos"
        FROM "people"
       WHERE "nth" <= ${DEMAND_TERMS_PER_PERSON}
       GROUP BY "term", "citySlug"
       ORDER BY "pos"
       LIMIT ${DEMAND_MAX_TERMS + 1}
    )
    SELECT p."term", p."citySlug", p."person", p."asked", p."lastAt", p."label", t."pos"
      FROM "people" p
      JOIN "top" t ON t."term" = p."term" AND t."citySlug" IS NOT DISTINCT FROM p."citySlug"
     WHERE p."nth" <= ${DEMAND_TERMS_PER_PERSON}`;
  const kept = rows.filter((r) => r.pos <= DEMAND_MAX_TERMS);
  const capped = kept.length < rows.length;
  if (capped) console.warn(`[buscas] "Lojas que a cidade pede" passou de ${DEMAND_MAX_TERMS} termos em ${days} dias: ficaram os de mais gente`);
  return { items: groupStoreDemand(kept), capped };
}

/** Erros registrados (/admin/erros) */
export async function getErrorLog() {
  const since = new Date(Date.now() - 86_400_000);
  const [rows, last24, bySource] = await Promise.all([
    db.errorLog.findMany({ orderBy: { lastAt: "desc" }, take: 100 }),
    db.errorLog.count({ where: { lastAt: { gte: since } } }),
    // por origem, em todos os registros (a lista só traz as 100 linhas mais recentes)
    db.errorLog.groupBy({ by: ["source"], _sum: { count: true } }),
  ]);
  const sumOf = (src: string) => bySource.filter((g) => g.source === src).reduce((n, g) => n + (g._sum.count ?? 0), 0);
  const server = sumOf("SERVER");
  const occurrences = bySource.reduce((n, g) => n + (g._sum.count ?? 0), 0);
  return { rows, last24, occurrences, server, browser: occurrences - server };
}
