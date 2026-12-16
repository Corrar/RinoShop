import "server-only";
import { db } from "@/lib/db";
import type { EventSource } from "@/lib/constants";
import { parseHours } from "@/lib/hours";
import { dayStart, localDayKey } from "@/lib/dates";
import { readOrderItems } from "@/lib/orders";
import { priceEstimate } from "@/lib/price-type";

export { localDayKey };

// ---------------------------------------------------------------------------
// Períodos do painel
// ---------------------------------------------------------------------------
export const PERIODS = [
  { key: "7", label: "7 dias", days: 7 },
  { key: "30", label: "30 dias", days: 30 },
  { key: "90", label: "90 dias", days: 90 },
  { key: "tudo", label: "Tudo", days: null },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export function resolvePeriod(raw: string | string[] | undefined) {
  const key = Array.isArray(raw) ? raw[0] : raw;
  return PERIODS.find((p) => p.key === key) ?? PERIODS[1];
}

const DAY = 86_400_000;
export function periodStart(days: number | null, now = new Date()): Date | null {
  if (!days) return null;
  return dayStart(localDayKey(new Date(now.getTime() - (days - 1) * DAY)));
}

// ---------------------------------------------------------------------------
// Resumo de eventos por canal
// ---------------------------------------------------------------------------
export type ChannelKey = "HOME" | "SEARCH" | "CATEGORY" | "AD" | "COUPONS" | "DIRECT";
export type ChannelStats = {
  views: number;
  whatsapp: number;
  phone: number;
  coupons: number;
  map: number;
  instagram: number;
  /** links da loja/produtos compartilhados pelos clientes */
  shares: number;
};
const emptyStats = (): ChannelStats => ({ views: 0, whatsapp: 0, phone: 0, coupons: 0, map: 0, instagram: 0, shares: 0 });

/** FAVORITES entra junto com "Direto" no painel */
const channelOf = (source: string): ChannelKey =>
  (["HOME", "SEARCH", "CATEGORY", "AD", "COUPONS"].includes(source) ? source : "DIRECT") as ChannelKey;

const TYPE_FIELD: Record<string, keyof ChannelStats | undefined> = {
  VIEW: "views",
  WHATSAPP_CLICK: "whatsapp",
  PHONE_CLICK: "phone",
  COUPON_COPY: "coupons",
  MAP_CLICK: "map",
  INSTAGRAM_CLICK: "instagram",
  SHARE: "shares",
};

export async function getChannelSummary(storeId: string, days: number | null) {
  const since = periodStart(days);
  const groups = await db.storeEvent.groupBy({
    by: ["source", "type"],
    where: { storeId, ...(since ? { createdAt: { gte: since } } : {}) },
    _count: { _all: true },
  });

  const channels: Record<ChannelKey, ChannelStats> = {
    HOME: emptyStats(),
    SEARCH: emptyStats(),
    CATEGORY: emptyStats(),
    AD: emptyStats(),
    COUPONS: emptyStats(),
    DIRECT: emptyStats(),
  };
  const totals = emptyStats();
  for (const g of groups) {
    const field = TYPE_FIELD[g.type];
    if (!field) continue;
    channels[channelOf(g.source as EventSource)][field] += g._count._all;
    totals[field] += g._count._all;
  }

  // período anterior de mesmo tamanho (para variação)
  let previous: ChannelStats | null = null;
  if (since && days) {
    const prevSince = new Date(since.getTime() - days * DAY);
    const prev = await db.storeEvent.groupBy({
      by: ["type"],
      where: { storeId, createdAt: { gte: prevSince, lt: since } },
      _count: { _all: true },
    });
    previous = emptyStats();
    for (const g of prev) {
      const field = TYPE_FIELD[g.type];
      if (field) previous[field] += g._count._all;
    }
  }
  return { channels, totals, previous, since };
}

// ---------------------------------------------------------------------------
// Série diária (gráfico "Por dia")
// ---------------------------------------------------------------------------
export type DailyPoint = { day: string; label: string; views: number; contacts: number; coupons: number };

export async function getDailySeries(storeId: string, days: number | null): Promise<DailyPoint[]> {
  const now = new Date();
  let since = periodStart(days, now);
  if (!since) {
    const first = await db.storeEvent.findFirst({
      where: { storeId },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const floor = periodStart(365, now)!;
    since = first ? new Date(Math.max(dayStart(localDayKey(first.createdAt)).getTime(), floor.getTime())) : periodStart(30, now)!;
  }
  const events = await db.storeEvent.findMany({
    where: {
      storeId,
      createdAt: { gte: since },
      type: { in: ["VIEW", "WHATSAPP_CLICK", "PHONE_CLICK", "COUPON_COPY"] },
    },
    select: { type: true, createdAt: true },
  });

  const points = new Map<string, DailyPoint>();
  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
  for (let t = since.getTime(); t <= now.getTime(); t += DAY) {
    const key = localDayKey(new Date(t + 1));
    if (!points.has(key))
      points.set(key, {
        day: key,
        label: fmt.format(new Date(`${key}T12:00:00Z`)).replace(".", ""),
        views: 0,
        contacts: 0,
        coupons: 0,
      });
  }
  for (const e of events) {
    const p = points.get(localDayKey(e.createdAt));
    if (!p) continue;
    if (e.type === "VIEW") p.views++;
    else if (e.type === "COUPON_COPY") p.coupons++;
    else p.contacts++;
  }
  return [...points.values()];
}

// ---------------------------------------------------------------------------
// Por cupom / destaque
// ---------------------------------------------------------------------------
export async function getCouponCopies(storeId: string, since?: Date | null) {
  const rows = await db.storeEvent.groupBy({
    by: ["refId"],
    where: { storeId, type: "COUPON_COPY", refId: { not: null }, ...(since ? { createdAt: { gte: since } } : {}) },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.refId!, r._count._all]));
}

export async function getRefBreakdown(storeId: string, days: number | null) {
  const since = periodStart(days);
  const [coupons, copies, promotions, untagged] = await Promise.all([
    db.coupon.findMany({ where: { storeId }, orderBy: { createdAt: "desc" } }),
    getCouponCopies(storeId, since),
    db.promotion.findMany({
      where: { storeId, status: { in: ["ACTIVE", "EXPIRED"] }, ...(since ? { endsAt: { gte: since } } : {}) },
      include: { adProduct: true },
      orderBy: { startsAt: "desc" },
      take: 12,
    }),
    db.storeEvent.count({
      where: { storeId, type: "COUPON_COPY", refId: null, ...(since ? { createdAt: { gte: since } } : {}) },
    }),
  ]);
  return {
    coupons: coupons
      .map((c) => ({ ...c, copies: copies.get(c.id) ?? 0 }))
      .sort((a, b) => b.copies - a.copies),
    untaggedCopies: untagged,
    promotions,
  };
}

// ---------------------------------------------------------------------------
// Checklist "Complete sua loja"
// ---------------------------------------------------------------------------
export type ChecklistItem = { key: string; label: string; hint: string; done: boolean; href: string };

type ChecklistStore = {
  logoUrl: string | null;
  coverUrl: string | null;
  description: string;
  openingHours: string;
  /** "Produtos sob consulta": a loja não precisa cadastrar o estoque */
  catalogOnRequest: boolean;
};

export async function getStoreChecklist(store: ChecklistStore & { id: string }) {
  const [products, coupons] = await Promise.all([
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id } }),
  ]);
  return checklistItems(store, { products, coupons });
}

export function checklistItems(store: ChecklistStore, { products, coupons }: { products: number; coupons: number }) {
  const hours = parseHours(store.openingHours);
  const items: ChecklistItem[] = [
    { key: "logo", label: "Envie o logo", hint: "Lojas com logo recebem mais cliques.", done: Boolean(store.logoUrl), href: "/painel/loja#visual" },
    { key: "capa", label: "Coloque uma foto de capa", hint: "A fachada ajuda o cliente a te achar.", done: Boolean(store.coverUrl), href: "/painel/loja#visual" },
    { key: "descricao", label: "Escreva uma descrição", hint: "Conte o que você vende em 2 ou 3 frases.", done: store.description.trim().length >= 20, href: "/painel/loja#sobre" },
    { key: "horarios", label: "Informe os horários", hint: "Mostramos “Aberto agora” automaticamente.", done: Object.values(hours).some((d) => d.length > 0), href: "/painel/loja#horarios" },
    // produtos sob consulta: o painel diz que não precisa cadastrar o estoque, então o item sai da lista
    ...(store.catalogOnRequest
      ? []
      : [{ key: "produtos", label: "Cadastre 3 produtos ou serviços", hint: "Mostre preços e fotos.", done: products >= 3, href: "/painel/produtos" }]),
    { key: "cupom", label: "Crie um cupom", hint: "Cupons aparecem na aba Cupons do app.", done: coupons > 0, href: "/painel/cupons/novo" },
  ];
  return { items, done: items.filter((i) => i.done).length, total: items.length };
}

// ---------------------------------------------------------------------------
// Vagas de destaque
// ---------------------------------------------------------------------------
/** Status que ocupam vaga (pagos aguardando análise também reservam a vaga). */
export const SLOT_STATUSES = ["ACTIVE", "PENDING_REVIEW"];

/**
 * Vagas livres de um produto de mídia no período [start, end): maxActive menos o
 * maior número de destaques simultâneos em qualquer dia do período.
 */
export async function getAdRemainingSlots(adProductId: string, maxActive: number, start: Date, end: Date) {
  const overlapping = await db.promotion.findMany({
    where: { adProductId, status: { in: SLOT_STATUSES }, startsAt: { lt: end }, endsAt: { gt: start } },
    select: { startsAt: true, endsAt: true },
  });
  let peak = 0;
  for (let t = start.getTime(); t < end.getTime(); t += DAY) {
    const dayEnd = Math.min(t + DAY, end.getTime());
    const n = overlapping.filter((p) => p.startsAt.getTime() < dayEnd && p.endsAt.getTime() > t).length;
    if (n > peak) peak = n;
  }
  return Math.max(0, maxActive - peak);
}

/** Período de um destaque: começa à 00:00 (Rinópolis) do dia escolhido */
export function promotionWindow(startDay: string, days: number) {
  const start = dayStart(startDay);
  return { start, end: new Date(start.getTime() + days * DAY) };
}

export const todayKey = () => localDayKey(new Date());

// ---------------------------------------------------------------------------
// Pedidos pelo app (/painel/pedidos)
// ---------------------------------------------------------------------------
// Fontes:
//  - tabela Order: pedidos feitos pelo app (channel APP, com ou sem conta) e os
//    registros antigos de quem enviou pelo WhatsApp logado — itens e valores;
//    cancelados ficam de fora;
//  - eventos WHATSAPP_CLICK "cart" (formato antigo, só WhatsApp): contam pedidos
//    sem conta de antes do pedido pelo app; PRODUCT_ORDER alimenta o ranking.
const TZ_MS = 3 * 3_600_000;
const ORDER_SAMPLE = 3000;

export type OrderInsights = {
  sent: number;
  sentPrev: number | null;
  valued: number;
  revenue: number;
  revenuePrev: number | null;
  avgTicket: number;
  avgItems: number;
  delivery: number;
  pickup: number;
  withCoupon: number;
  coupons: { code: string; count: number }[];
  byHour: number[];
  byWeekday: number[];
  top: { productId: string; name: string; orders: number; qty: number; revenue: number; exists: boolean }[];
  recent: {
    id: string;
    createdAt: Date;
    items: { name: string; qty: number }[];
    /** valor em aberto: tem item "a partir de" (FROM) ou sob orçamento (QUOTE) */
    estimate: "QUOTE" | "FROM" | null;
    itemCount: number;
    total: number;
    mode: string | null;
    couponCode: string | null;
    deliveryPending: boolean;
  }[];
};

export async function getOrderInsights(storeId: string, days: number | null): Promise<OrderInsights> {
  const since = periodStart(days);
  const range = since ? { createdAt: { gte: since } } : {};
  const prevRange = since && days ? { createdAt: { gte: new Date(since.getTime() - days * DAY), lt: since } } : null;

  const live = { storeId, status: { not: "CANCELLED" as const } };
  const [sentEvents, sentPrev, orders, prevAgg, productGroups, appPrev] = await Promise.all([
    db.storeEvent.findMany({
      where: { storeId, type: "WHATSAPP_CLICK", refId: "cart", ...range },
      select: { createdAt: true },
      take: 20_000,
    }),
    prevRange ? db.storeEvent.count({ where: { storeId, type: "WHATSAPP_CLICK", refId: "cart", ...prevRange } }) : null,
    db.order.findMany({
      where: { ...live, ...range },
      orderBy: { createdAt: "desc" },
      take: ORDER_SAMPLE,
      select: {
        id: true,
        channel: true,
        items: true,
        itemCount: true,
        total: true,
        mode: true,
        couponCode: true,
        deliveryCharged: true,
        createdAt: true,
      },
    }),
    prevRange ? db.order.aggregate({ where: { ...live, ...prevRange }, _sum: { total: true } }) : null,
    db.storeEvent.groupBy({
      by: ["refId"],
      where: { storeId, type: "PRODUCT_ORDER", refId: { not: null }, ...range },
      _count: { _all: true },
      orderBy: { _count: { refId: "desc" } },
      take: 10,
    }),
    prevRange ? db.order.count({ where: { ...live, channel: "APP", ...prevRange } }) : null,
  ]);

  // horários/dias: pedidos do app + envios antigos pelo WhatsApp (eventos, que já
  // incluem os registros WHATSAPP salvos de quem estava logado)
  const appOrders = orders.filter((o) => o.channel === "APP");
  const legacyStamps = sentEvents.length >= orders.length - appOrders.length
    ? sentEvents.map((e) => e.createdAt)
    : orders.filter((o) => o.channel !== "APP").map((o) => o.createdAt);
  const stamps = [...legacyStamps, ...appOrders.map((o) => o.createdAt)];
  const byHour = Array.from({ length: 24 }, () => 0);
  const byWeekday = Array.from({ length: 7 }, () => 0);
  for (const t of stamps) {
    const local = new Date(t.getTime() - TZ_MS);
    byHour[local.getUTCHours()]++;
    byWeekday[local.getUTCDay()]++;
  }

  // itens e valores (pedidos de quem tem conta)
  const perProduct = new Map<string, { name: string; qty: number; revenue: number; orders: number }>();
  const couponCount = new Map<string, number>();
  let revenue = 0;
  let items = 0;
  let delivery = 0;
  let pickup = 0;
  let withCoupon = 0;
  const parsed = orders.map((o) => {
    const list = readOrderItems(o.items);
    revenue += o.total;
    items += o.itemCount;
    if (o.mode === "DELIVERY") delivery++;
    else if (o.mode === "PICKUP") pickup++;
    if (o.couponCode) {
      withCoupon++;
      couponCount.set(o.couponCode, (couponCount.get(o.couponCode) ?? 0) + 1);
    }
    const seen = new Set<string>();
    for (const it of list) {
      const p = perProduct.get(it.productId) ?? { name: it.name, qty: 0, revenue: 0, orders: 0 };
      p.qty += it.qty;
      p.revenue += it.qty * it.unitPrice;
      if (!seen.has(it.productId)) p.orders++;
      seen.add(it.productId);
      perProduct.set(it.productId, p);
    }
    return { o, list };
  });

  // top produtos: em quantos pedidos apareceu (eventos) + unidades/valor (pedidos salvos)
  const topIds = productGroups.map((g) => g.refId!).filter(Boolean);
  if (!topIds.length) {
    topIds.push(...[...perProduct.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 10).map(([id]) => id));
  }
  const products = topIds.length
    ? await db.product.findMany({ where: { storeId, id: { in: topIds } }, select: { id: true, name: true } })
    : [];
  const nameOf = new Map(products.map((p) => [p.id, p.name]));
  const eventCount = new Map(productGroups.map((g) => [g.refId!, g._count._all]));
  const top = topIds.map((id) => {
    const agg = perProduct.get(id);
    return {
      productId: id,
      name: nameOf.get(id) ?? agg?.name ?? "Produto removido",
      // pedidos salvos (sem os cancelados) quando há; senão os envios antigos pelo WhatsApp (eventos)
      orders: agg ? agg.orders : appOrders.length ? 0 : (eventCount.get(id) ?? 0),
      qty: agg?.qty ?? 0,
      revenue: agg?.revenue ?? 0,
      exists: nameOf.has(id),
    };
  });
  // produto que só saiu em pedido cancelado não entra no ranking
  const ranked = top.filter((t) => t.orders > 0 || t.qty > 0).sort((a, b) => b.orders - a.orders || b.qty - a.qty);

  const valued = orders.length;
  return {
    sent: Math.max(sentEvents.length, valued - appOrders.length) + appOrders.length,
    sentPrev: sentPrev == null ? null : sentPrev + (appPrev ?? 0),
    valued,
    revenue,
    revenuePrev: prevAgg ? (prevAgg._sum?.total ?? 0) : null,
    avgTicket: valued ? Math.round(revenue / valued) : 0,
    avgItems: valued ? items / valued : 0,
    delivery,
    pickup,
    withCoupon,
    coupons: [...couponCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code, count]) => ({ code, count })),
    byHour,
    byWeekday,
    top: ranked,
    recent: parsed.slice(0, 20).map(({ o, list }) => ({
      id: o.id,
      createdAt: o.createdAt,
      items: list.map((i) => ({ name: i.name, qty: i.qty })),
      estimate: priceEstimate(list.map((i) => i.priceType)),
      itemCount: o.itemCount,
      total: o.total,
      mode: o.mode,
      couponCode: o.couponCode,
      deliveryPending: o.mode === "DELIVERY" && o.deliveryCharged == null,
    })),
  };
}
