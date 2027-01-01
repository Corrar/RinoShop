import type { Prisma } from "@prisma/client";
import "server-only";
import { db } from "@/lib/db";
import { CONTACT_REFS, type EventSource } from "@/lib/constants";
import { checklistItems, type ReadinessStore } from "@/lib/store-readiness";
import { readinessCounts } from "@/lib/queries/readiness";
import { agendaDay, type AgendaDay } from "@/lib/agenda-blocks";
import { toReturn } from "@/lib/clients/queue";
import { quiet } from "@/lib/clients/server";
import { hiddenAreas } from "@/lib/painel-kit";
import { slotDay } from "@/lib/preferred-slot";
import type { TradeKit } from "@/lib/trade-kits";
import type { TradePack } from "@/lib/trade-packs";
import { dayStart, localDayKey } from "@/lib/dates";
import { zonedClock } from "@/lib/hours";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { adPlaces, adPlaceWhere, remainingSlots, type AdStore } from "@/lib/ad-slots";
import { donePixToCheck, readOrderItems } from "@/lib/orders";
import { orderTotalText, priceEstimate, type Estimate } from "@/lib/price-type";
import { amountText, type MeasureUnit } from "@/lib/measure";
import { nameWithAmount } from "@/lib/weigh-order";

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
/** Começo do período, à meia-noite no relógio da loja */
export function periodStart(days: number | null, now = new Date(), tz: StoreZone = DEFAULT_ZONE): Date | null {
  if (!days) return null;
  return dayStart(localDayKey(new Date(now.getTime() - (days - 1) * DAY), tz), tz);
}

// ---------------------------------------------------------------------------
// Hoje na loja (início do painel)
// ---------------------------------------------------------------------------
/** Pedidos e vendas de hoje e de ontem (relógio da loja, sem cancelados) e o que está na fila agora */
export async function getStoreToday(storeId: string, tz: StoreZone = DEFAULT_ZONE, now = new Date()) {
  const today = dayStart(localDayKey(now, tz), tz);
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getTime() - (6 - i) * DAY));
  const app = { storeId, channel: "APP" };
  const queue = (status: "NEW" | "ACCEPTED" | "READY") => db.order.count({ where: { ...app, status } });
  // o cliente também pode dizer que pagou depois de concluído: conta enquanto o pedido está no quadro
  const pix: Prisma.OrderWhereInput = {
    ...app,
    pixClaimedAt: { not: null },
    paidAt: null,
    OR: [{ status: { in: ["ACCEPTED", "READY"] } }, donePixToCheck(now)],
  };
  const [sold, waiting, preparing, ready, pixToCheck, pixOrder] = await Promise.all([
    db.order.findMany({ where: { ...app, status: { not: "CANCELLED" }, createdAt: { gte: days[0] } }, select: { createdAt: true, total: true } }),
    queue("NEW"),
    queue("ACCEPTED"),
    queue("READY"),
    db.order.count({ where: pix }),
    db.order.findFirst({ where: pix, orderBy: { createdAt: "asc" }, select: { id: true } }),
  ]);
  const week = days.map((d) => ({ day: localDayKey(d, tz), orders: 0, revenue: 0 }));
  const byDay = new Map(week.map((d) => [d.day, d]));
  for (const o of sold) {
    const d = byDay.get(localDayKey(o.createdAt, tz));
    if (!d) continue;
    d.orders++;
    d.revenue += o.total;
  }
  return { today: week[6], yesterday: week[5], week, waiting, preparing, ready, pixToCheck, pixOrderId: pixOrder?.id ?? null };
}

export type WaitingOrder = {
  id: string;
  number: number | null;
  /** primeiro nome do cliente */
  name: string;
  /** "2× Bolo de pote, 1× Torta (2 kg)" */
  items: string;
  imageUrl: string | null;
  mode: string | null;
  /** "R$ 68,00", "R$ 85,00+" (a partir de) ou "Orçamento", como no quadro */
  total: string;
  /** há quantos minutos chegou */
  minutes: number;
};

/** Pedidos novos ainda sem aceite, o mais antigo primeiro (os primeiros `take`) */
export async function getWaitingOrders(storeId: string, now = new Date(), take = 3): Promise<WaitingOrder[]> {
  const rows = await db.order.findMany({
    where: { storeId, channel: "APP", status: "NEW" },
    orderBy: { createdAt: "asc" },
    take,
    select: {
      id: true,
      number: true,
      customerName: true,
      mode: true,
      total: true,
      createdAt: true,
      slotMoves: true,
      updatedAt: true,
      items: true,
      lines: { select: { name: true, qty: true, product: { select: { imageUrl: true } } } },
    },
  });
  return rows.map((o) => {
    const items = readOrderItems(o.items);
    return {
      id: o.id,
      number: o.number,
      name: o.customerName.trim().split(/\s+/)[0] || "Cliente",
      items: (items.length ? items : o.lines).map((i) => `${i.qty}× ${nameWithAmount(i)}`).join(", "),
      imageUrl: o.lines.find((l) => l.product?.imageUrl)?.product?.imageUrl ?? null,
      mode: o.mode,
      total: orderTotalText({ total: o.total, items }, true),
      // remarcado volta a esperar o aceite: conta da troca
      minutes: Math.max(0, Math.floor((now.getTime() - (o.slotMoves ? o.updatedAt : o.createdAt).getTime()) / 60_000)),
    };
  });
}

/** O que mais saiu nos últimos 7 dias, em unidades (sem cancelados; produto apagado não entra) */
export async function getBestSellers(storeId: string, tz: StoreZone = DEFAULT_ZONE, now = new Date(), take = 6) {
  const since = periodStart(7, now, tz)!;
  const sold = await db.orderItem.groupBy({
    by: ["productId"],
    where: { product: { storeId }, order: { storeId, channel: "APP", status: { not: "CANCELLED" }, createdAt: { gte: since } } },
    _sum: { qty: true },
    orderBy: [{ _sum: { qty: "desc" } }, { productId: "asc" }],
    take,
  });
  const ids = sold.map((s) => s.productId).filter((id): id is string => id !== null);
  if (!ids.length) return [];
  const products = await db.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, section: true, tags: true, imageUrl: true, stock: true, available: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return sold.flatMap((s) => {
    const p = s.productId ? byId.get(s.productId) : undefined;
    return p ? [{ ...p, sold: s._sum.qty ?? 0 }] : [];
  });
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

export async function getChannelSummary(storeId: string, days: number | null, tz: StoreZone = DEFAULT_ZONE) {
  const since = periodStart(days, undefined, tz);
  const groups = await db.storeEvent.groupBy({
    by: ["source", "type"],
    where: { storeId, ...(since ? { createdAt: { gte: since } } : {}), ...CONTACT_REFS },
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
      where: { storeId, createdAt: { gte: prevSince, lt: since }, ...CONTACT_REFS },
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

export async function getDailySeries(storeId: string, days: number | null, tz: StoreZone = DEFAULT_ZONE): Promise<DailyPoint[]> {
  const now = new Date();
  let since = periodStart(days, now, tz);
  if (!since) {
    const first = await db.storeEvent.findFirst({
      where: { storeId },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const floor = periodStart(365, now, tz)!;
    since = first ? new Date(Math.max(dayStart(localDayKey(first.createdAt, tz), tz).getTime(), floor.getTime())) : periodStart(30, now, tz)!;
  }
  const events = await db.storeEvent.findMany({
    where: {
      storeId,
      createdAt: { gte: since },
      type: { in: ["VIEW", "WHATSAPP_CLICK", "PHONE_CLICK", "COUPON_COPY"] },
      ...CONTACT_REFS,
    },
    select: { type: true, createdAt: true },
  });

  const points = new Map<string, DailyPoint>();
  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
  for (let t = since.getTime(); t <= now.getTime(); t += DAY) {
    const key = localDayKey(new Date(t + 1), tz);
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
    const p = points.get(localDayKey(e.createdAt, tz));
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

export async function getRefBreakdown(storeId: string, days: number | null, tz: StoreZone = DEFAULT_ZONE) {
  const since = periodStart(days, undefined, tz);
  const [coupons, copies, promotions, untagged] = await Promise.all([
    db.coupon.findMany({ where: { storeId, userId: null }, orderBy: { createdAt: "desc" } }),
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
// Checklist "Sua loja pronta para vender" (passos em store-readiness.ts)
// ---------------------------------------------------------------------------
export async function getStoreChecklist(store: ReadinessStore & { id: string }, kit: TradeKit, pack: TradePack | null = null) {
  const counts = await readinessCounts([store.id]);
  return checklistItems(store, counts.get(store.id) ?? { products: 0, withPhoto: 0, coupons: 0, shared: false }, kit, pack);
}

// ---------------------------------------------------------------------------
// Painel conforme a profissão (lib/painel-kit.ts)
// ---------------------------------------------------------------------------
/** As telas guardadas deste kit, menos as que a loja está usando. Kit que não guarda nada não consulta o banco */
export async function hiddenPanelAreas(store: { id: string; loyaltyEnabled: boolean; referralEnabled: boolean }, kit: TradeKit, tz: StoreZone, now = new Date()): Promise<string[]> {
  if (!kit.quiet.length) return [];
  const storeId = store.id;
  const [coupon, deal, ad, work, courier] = await Promise.all([
    db.coupon.findFirst({ where: { storeId, userId: null, active: true, OR: [{ endsAt: null }, { endsAt: { gte: now } }] }, select: { id: true } }),
    db.storeDeal.findFirst({ where: { storeId, active: true, OR: [{ endDay: null }, { endDay: { gte: slotDay(now, 0, tz) } }] }, select: { id: true } }),
    db.promotion.findFirst({ where: { storeId, OR: [{ status: { in: ["PENDING_PAYMENT", "PENDING_REVIEW"] } }, { status: "ACTIVE", endsAt: { gte: now } }] }, select: { id: true } }),
    db.portfolioItem.findFirst({ where: { storeId }, select: { id: true } }),
    db.courierDeal.findFirst({ where: { storeId, acceptedAt: { not: null } }, select: { id: true } }),
  ]);
  return hiddenAreas(kit, { couriers: Boolean(courier), coupons: Boolean(coupon), deal: Boolean(deal), ads: Boolean(ad), works: Boolean(work), loyalty: store.loyaltyEnabled, referral: store.referralEnabled });
}

/** Os números do Início de quem atende pacientes. Só contagens: nada da ficha é aberto. `agenda`: a de hoje, se já foi pedida */
export async function getClientsToday(storeId: string, tz: StoreZone, now = new Date(), agenda?: Promise<AgendaDay>): Promise<{ visits: number; back: number; total: number }> {
  const today = slotDay(now, 0, tz);
  const [day, back, total] = await Promise.all([
    agenda ?? agendaDay(storeId, today, now),
    toReturn(storeId, today, now),
    quiet("contar", () => db.storeClient.count({ where: { storeId, light: false, archivedAt: null } })),
  ]);
  return { visits: day.items.filter((i) => i.status !== "MISSED").length, back: back.length, total };
}

// ---------------------------------------------------------------------------
// Vagas de destaque
// ---------------------------------------------------------------------------
/** Status que ocupam vaga (pagos aguardando análise também reservam a vaga). */
export const SLOT_STATUSES = ["ACTIVE", "PENDING_REVIEW"];

type AdPlace = { id: string; type: string; maxActive: number };

/**
 * Vagas livres para a loja num produto de mídia no período [start, end): as vagas do lugar menos o
 * maior número de destaques simultâneos em qualquer dia do período.
 */
export async function getAdRemainingSlots(ad: AdPlace, store: AdStore, start: Date, end: Date) {
  return remainingSlots(await adSpans(ad, store, start, end), adPlaces(ad), start, end);
}

/** Destaques que cruzam o período e disputam vaga com os da loja (mesma cidade; no topo da categoria, mesma categoria) */
export async function adSpans(ad: Pick<AdPlace, "id" | "type">, store: AdStore, start: Date, end: Date) {
  return db.promotion.findMany({
    where: { adProductId: ad.id, status: { in: SLOT_STATUSES }, store: adPlaceWhere(ad.type, store), startsAt: { lt: end }, endsAt: { gt: start } },
    select: { startsAt: true, endsAt: true },
  });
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
  /** pedidos com preço nos itens (os só de serviço sob orçamento ficam de fora): é a conta do ticket médio */
  priced: number;
  revenue: number;
  revenuePrev: number | null;
  avgTicket: number;
  avgItems: number;
  delivery: number;
  pickup: number;
  withCoupon: number;
  coupons: { code: string; count: number }[];
  /** pedidos em que a promoção do dia entrou (pelo nome gravado no pedido) */
  withDeal: number;
  deals: { title: string; count: number }[];
  byHour: number[];
  byWeekday: number[];
  top: {
    productId: string;
    name: string;
    orders: number;
    qty: number;
    /** por kg ou medida: o que saiu somado ("12,5 kg"), no lugar das unidades; null = vendido por item (ou dos dois jeitos no período) */
    amount: string | null;
    revenue: number;
    exists: boolean;
  }[];
  recent: {
    id: string;
    createdAt: Date;
    items: { name: string; qty: number }[];
    /** valor em aberto: tem item "a partir de" (FROM), sob orçamento (QUOTE) ou que falta pesar (ABOUT) */
    estimate: Estimate;
    itemCount: number;
    total: number;
    mode: string | null;
    couponCode: string | null;
    dealTitle: string | null;
    deliveryPending: boolean;
  }[];
};

export async function getOrderInsights(storeId: string, days: number | null, tz: StoreZone = DEFAULT_ZONE): Promise<OrderInsights> {
  const since = periodStart(days, undefined, tz);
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
        subtotal: true,
        total: true,
        mode: true,
        couponCode: true,
        dealTitle: true,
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
  // o pico é no relógio da cidade da loja
  for (const t of stamps) {
    const { day, minutes } = zonedClock(t, tz);
    byHour[Math.floor(minutes / 60)]++;
    byWeekday[day]++;
  }

  // itens e valores (pedidos de quem tem conta)
  const perProduct = new Map<string, { name: string; qty: number; revenue: number; orders: number; unit: MeasureUnit | null; amount: number }>();
  const couponCount = new Map<string, number>();
  const dealCount = new Map<string, number>();
  let revenue = 0;
  let items = 0;
  let delivery = 0;
  let pickup = 0;
  let withCoupon = 0;
  let withDeal = 0;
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
    if (o.dealTitle) {
      withDeal++;
      dealCount.set(o.dealTitle, (dealCount.get(o.dealTitle) ?? 0) + 1);
    }
    const seen = new Set<string>();
    for (const it of list) {
      const p = perProduct.get(it.productId) ?? { name: it.name, qty: 0, revenue: 0, orders: 0, unit: it.measure?.unit ?? null, amount: 0 };
      p.qty += it.qty;
      p.revenue += it.qty * it.unitPrice;
      // mudou de jeito no meio do período: não dá para somar kg com unidades
      if (p.unit !== (it.measure?.unit ?? null)) p.unit = null;
      p.amount += it.measure?.amount ?? 0;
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
      amount: agg?.unit ? amountText(agg.unit, agg.amount) : null,
      revenue: agg?.revenue ?? 0,
      exists: nameOf.has(id),
    };
  });
  // produto que só saiu em pedido cancelado não entra no ranking
  const ranked = top.filter((t) => t.orders > 0 || t.qty > 0).sort((a, b) => b.orders - a.orders || b.qty - a.qty);

  const valued = orders.length;
  // sem preço nos itens, o total é zero ou só o deslocamento: não é o valor do pedido
  const pricedOrders = orders.filter((o) => o.subtotal > 0);
  const priced = pricedOrders.length;
  return {
    sent: Math.max(sentEvents.length, valued - appOrders.length) + appOrders.length,
    sentPrev: sentPrev == null ? null : sentPrev + (appPrev ?? 0),
    valued,
    priced,
    revenue,
    revenuePrev: prevAgg ? (prevAgg._sum?.total ?? 0) : null,
    avgTicket: priced ? Math.round(pricedOrders.reduce((s, o) => s + o.total, 0) / priced) : 0,
    avgItems: valued ? items / valued : 0,
    delivery,
    pickup,
    withCoupon,
    coupons: [...couponCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([code, count]) => ({ code, count })),
    withDeal,
    deals: [...dealCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([title, count]) => ({ title, count })),
    byHour,
    byWeekday,
    top: ranked,
    recent: parsed.slice(0, 20).map(({ o, list }) => ({
      id: o.id,
      createdAt: o.createdAt,
      items: list.map((i) => ({ name: nameWithAmount(i), qty: i.qty })),
      estimate: priceEstimate(list.map((i) => i.priceType)),
      itemCount: o.itemCount,
      total: o.total,
      mode: o.mode,
      couponCode: o.couponCode,
      dealTitle: o.dealTitle,
      deliveryPending: o.mode === "DELIVERY" && o.deliveryCharged == null,
    })),
  };
}
