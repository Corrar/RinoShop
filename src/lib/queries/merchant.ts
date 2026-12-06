import "server-only";
import { db } from "@/lib/db";
import type { EventSource } from "@/lib/constants";
import { parseHours } from "@/lib/hours";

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
/** Rinópolis (America/Sao_Paulo) está em UTC-3 o ano todo desde 2019. */
const TZ_OFFSET_MS = 3 * 3_600_000;

/** "YYYY-MM-DD" no fuso de Rinópolis */
export function localDayKey(d: Date) {
  return new Date(d.getTime() - TZ_OFFSET_MS).toISOString().slice(0, 10);
}
/** meia-noite (fuso de Rinópolis) do dia `key` */
function dayStart(key: string) {
  return new Date(new Date(`${key}T00:00:00.000Z`).getTime() + TZ_OFFSET_MS);
}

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
};
const emptyStats = (): ChannelStats => ({ views: 0, whatsapp: 0, phone: 0, coupons: 0, map: 0, instagram: 0 });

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

export async function getStoreChecklist(store: {
  id: string;
  logoUrl: string | null;
  coverUrl: string | null;
  description: string;
  openingHours: string;
}) {
  const [products, coupons] = await Promise.all([
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id } }),
  ]);
  const hours = parseHours(store.openingHours);
  const items: ChecklistItem[] = [
    { key: "logo", label: "Envie o logo", hint: "Lojas com logo recebem mais cliques.", done: Boolean(store.logoUrl), href: "/painel/loja#visual" },
    { key: "capa", label: "Coloque uma foto de capa", hint: "A fachada ajuda o cliente a te achar.", done: Boolean(store.coverUrl), href: "/painel/loja#visual" },
    { key: "descricao", label: "Escreva uma descrição", hint: "Conte o que você vende em 2 ou 3 frases.", done: store.description.trim().length >= 20, href: "/painel/loja#sobre" },
    { key: "horarios", label: "Informe os horários", hint: "Mostramos “Aberto agora” automaticamente.", done: Object.values(hours).some((d) => d.length > 0), href: "/painel/loja#horarios" },
    { key: "produtos", label: "Cadastre 3 produtos ou serviços", hint: "Mostre preços e fotos.", done: products >= 3, href: "/painel/produtos" },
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
